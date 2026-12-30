// One immutable preview digest per call. Confirm the entire manifest before sending.
globalThis.knowledgeBatches={
 async plan({doc,parts,limit,columns,goal,assist,progress=()=>{}}){
  if(!parts.length||!Number.isInteger(limit)||limit<1||new Set(parts.map(p=>p.n)).size!==parts.length)throw Error('请核对片段数量和编号。')
  const jobs=[]
  async function prepare(group){
   const body={id:doc.id,version:doc.version,purpose:'knowledge',mode:'create',columns,goal,fragments:group.map(({n,text})=>({n,text}))}
   let preview
   try{preview=await assist({...body,action:'preview'})}
   catch(e){
    if(!e.message.includes('所选内容过长')||group.length===1)throw e
    const half=Math.ceil(group.length/2)
    await prepare(group.slice(0,half));await prepare(group.slice(half));return
   }
   const model=JSON.parse(preview.payload).model
   if(jobs.length&&(jobs[0].url!==preview.url||jobs[0].model!==model))throw Error('模型配置已改变，请重新预览。')
   jobs.push({...preview,body,model})
   progress(jobs.length)
  }
  for(let i=0;i<parts.length;i+=limit)await prepare(parts.slice(i,i+limit))
  return jobs
 },
 async execute(jobs,{assist,cache,update,stop}){
  let cursor=0
  async function worker(){
   while(cursor<jobs.length&&!stop()){
    const j=jobs[cursor++]
    if(j.result)continue
    j.error=''
    j.running=true
    update()
    try{
     const r=await assist({...j.body,action:'send',digest:j.digest,confirmed:true})
     if(!Array.isArray(r.items)||!r.trace)throw Error('无有效调用凭据，请核查。')
     j.result=r
     await cache(j.digest,r)
    }catch(e){j.error=e.message}
    finally{j.running=false;update()}
   }
  }
  await Promise.all([worker(),worker()])
 }
}

globalThis.knowledgeBatches.combine=function({jobs,parts,columns,doc}){
 const groups=new Map(),codes=new Map(),notes=[],covered=new Set(),claims=new Map()
 const index=(map,k,v)=>{if(!map.has(k))map.set(k,new Set());map.get(k).add(v)}
 for(const j of jobs){
  if(!j.result)throw Error('还有未完成的批次。')
  if(j.result.diagnostic)notes.push(j.result.trace+' · '+j.result.diagnostic)
  for(const x of j.result.items){
   if(!j.body.fragments.some(p=>p.n===x.n)||x.id!==doc.id||x.version!==doc.version||x.ai?.trace!==j.result.trace)throw Error('返回的片段或凭据不匹配。')
   if(!claims.has(x.n))claims.set(x.n,[])
   claims.get(x.n).push(x)
  }
 }
 for(const p of parts){
  const get=k=>columns[k]?String(p.cells?.[columns[k]]??'').trim():''
  const name=get('name'),code=get('code'),scope=get('system'),definition=get('definition')
  const binding=[scope,code].filter(Boolean).join(' · ')
  const mapping=name+' → '+binding
  const ref={id:doc.id,version:doc.version,name:doc.name,n:p.n,location:p.location,value:p.text}
  const local=[]
  if(name&&name.length<=500&&p.text.includes(name)){
   local.push([name,'概念',''])
   if(code&&mapping.length<=500&&p.text.includes(code)){
    local.push(['','映射',mapping])
    index(codes,binding,name)
   }
  }
  for(const t of (columns.term&&p.terms?.[columns.term])||[])if(t&&t.length<=500&&p.text.includes(t))local.push(['','术语',t])
  function add(target,ai){
   const k=JSON.stringify(target)
   if(!groups.has(k))groups.set(k,{target,refs:[],scopes:new Set(),meanings:new Set(),names:new Set(),bindings:new Set()})
   const g=groups.get(k)
   if(!g.refs.some(x=>x.n===p.n))g.refs.push(ai?{...ai,name:doc.name,location:p.location}:{...ref,target})
   if(scope)g.scopes.add(scope)
   if(definition)g.meanings.add(definition)
   if(name)g.names.add(name)
   if(code)g.bindings.add(binding)
   covered.add(p.n)
  }
  const answers=claims.get(p.n)||[]
  for(const x of answers){
   if(x.target[1]==='映射'&&local.some(t=>t[1]==='映射')&&x.target[2]!==mapping){
    notes.push(p.location+' · AI 映射表述与列对应不同，保留原列映射，需核对：'+x.target[2])
    continue
   }
   if(x.target[1]==='概念'&&local.some(t=>t[1]==='概念')&&x.target[0]!==name){
    notes.push(p.location+' · 模型建议的概念与原列不一致，保留原名：'+name+'；建议：'+x.target[0])
    continue
   }
   add(x.target,x)
  }
  for(const t of local)add(t)
 }
 const items=[]
 for(const g of groups.values()){
  const kind=g.target[1]
  let warning=''
  if(kind==='概念'&&(g.meanings.size>1||g.scopes.size>1||g.bindings.size>1))warning='同名但定义、范围或标识不同'
  if(kind==='术语'&&g.names.size>1)warning='多义候选，不能据此合并概念'
  if(kind==='映射'&&[...g.bindings].some(k=>codes.get(k)?.size>1))warning='同一标识对应多个名称'
  if(kind==='关系'||kind==='约束规则')warning='需核对适用范围与原文'
  if(kind==='术语'&&warning)warning+=' · '+[...g.names].join('、')
  items.push({target:g.target,refs:g.refs,warning})
 }
 const missing=parts.filter(p=>!covered.has(p.n)).map(p=>p.location)
 return {items,notes,missing,covered:covered.size,aiCovered:claims.size}
}
globalThis.knowledgeBatches.draft=function(items,kinds,doc,title,domain){
 const semantics=Object.fromEntries(kinds.map(k=>[k,{empty:'未定义',local:[]}]))
 const concepts=[],sources=[]
 for(const item of items){
  const [name,k,text]=item.target
  if(k==='概念')concepts.push({name})
  else semantics[k].local.push(text)
  sources.push(...item.refs)
 }
 return {name:title,domain,origin:'AI辅助创建 · 待人工复核',definition:{semantics,concepts,sources,systems:doc.systems||[]}}
}

globalThis.knowledgeBatches.panel=async function(ctx){
 const {jobs,parts,doc,assist,valid,root,esc,run,notice}=ctx
 const $=s=>root.querySelector(s),dest=$('#createSend'),msg=$('#createState')
 const store=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('knowledge-proposals',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('batches')
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(Error('浏览器无法保存进度，请检查网站存储设置。'))
 })
 const access=(method,...args)=>new Promise((resolve,reject)=>{
  const tx=store.transaction('batches',method==='get'?'readonly':'readwrite')
  const req=tx.objectStore('batches')[method](...args)
  tx.oncomplete=()=>resolve(req.result)
  tx.onabort=()=>reject(Error('浏览器未能保存进度。'))
 })
 for(let i=0;i<jobs.length;i++){
  const j=jobs[i]
  const saved=await access('get',j.digest)
  if(saved?.split&&saved.expires>Date.now()&&j.body.fragments.length>1){
   jobs.splice(i,1,...await knowledgeBatches.split(j,assist))
   i--
  }else if(saved?.expires>Date.now())j.result=saved.result
  else if(saved)await access('delete',j.digest)
 }
 if(!valid())return
 const host=document.createElement('section')
 dest.replaceChildren(host)
 const current=()=>valid()&&host.isConnected
 host.innerHTML='<h3>自动分批 · '+parts.length+' 个片段 · '+jobs.length+' 批</h3>'+
  '<p>'+esc(doc.name)+' v'+doc.version+' → '+esc(jobs[0].model)+' · '+esc(jobs[0].url)+'</p>'+
  '<p>范围为当前查找结果的全部页，与单页勾选无关。成功批次在本浏览器保留 7 天供续跑。暂停后已发送的批次仍会完成。</p>'+
  '<label><input id="batchRecover" type="checkbox"> 返回格式错误时自动拆半重试一次（每个失败批次最多追加两次调用，可能产生费用）</label>'+
  '<progress style="width:100%" max="'+jobs.length+'"></progress><p role="status"></p>'+
  '<div class="toolbar"><button class="primary" id="batchStart"></button><button id="batchPause" hidden>暂停后续批次</button><button id="batchSplit" hidden>拆小失败批次并预览</button><button id="batchForget">清除本次进度</button></div>'+
  '<details><summary>逐批查看发送内容、进度与异常</summary><div style="max-height:310px;overflow:auto"></div></details>'
 const start=$('#batchStart'),pause=$('#batchPause'),forget=$('#batchForget')
 const lines=jobs.map((j,i)=>{
  const d=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre')
  pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere'
  pre.textContent=j.payload
  d.append(summary,pre)
  host.querySelector('details div').append(d)
  return summary
 })
 let paused=false,busy=false
 const update=()=>{
  if(!current())return
  const done=jobs.filter(j=>j.result).length,fail=jobs.filter(j=>j.error&&!j.result).length
  host.querySelector('progress').value=done
  host.querySelector('[role=status]').textContent='已完成 '+done+' / '+jobs.length+' 批 · 失败 '+fail+' 批 · '+(busy?paused?'等待已发出的请求结束':'正在处理…':done===jobs.length?'可核对合并结果':fail?'请核对异常，重试可能再次计费':'等待确认')
  lines.forEach((s,i)=>{
   const j=jobs[i]
   s.textContent='第 '+(i+1)+' 批 · '+j.body.fragments.length+' 个片段 · '+(j.result?'已完成 '+j.result.items.length+' 项 · '+j.result.trace+(j.error?' · '+j.error:''):j.running?'正在提取':j.error||'未发送')
  })
  host.querySelector('#batchSplit').hidden=busy||!jobs.some(j=>!j.result&&j.error&&j.body.fragments.length>1)
  start.hidden=busy||done===jobs.length
  start.textContent=(fail?'确认重试及继续':done?'确认继续发送':ctx.onExtract?'确认发送并提取':'确认发送并自动建模')+'（'+(jobs.length-done)+' 批）'
  pause.hidden=!busy
  forget.disabled=busy
  host.querySelector('#batchRecover').disabled=busy
  if(fail)host.querySelector('details').open=true
 }
 function finish(){
  update()
  if(current()&&jobs.every(j=>j.result)){
   if(ctx.onExtract)ctx.onExtract(jobs.flatMap(j=>j.result.items))
   else knowledgeBatches.review(ctx,knowledgeBatches.combine(ctx))
  }
 }
 msg.textContent='请核对发送范围和模型接口。不会自动发布。'
 forget.onclick=run(async()=>{
  if(!confirm('清除本次本地进度？再次发送会重新调用模型。'))return
  for(const j of jobs){await access('delete',j.digest);delete j.result;delete j.error}
  $('#createCandidates').replaceChildren()
  update()
 })
 $('#batchSplit').onclick=run(async()=>{
  start.disabled=forget.disabled=true
  try{
   for(const j of jobs)if(!j.result&&j.error&&j.body.fragments.length>1){
    await access('put',{split:true,expires:Date.now()+7*86400000},j.digest)
   }
   if(current())await knowledgeBatches.panel(ctx)
  }finally{start.disabled=forget.disabled=false}
 })
 pause.onclick=()=>{paused=true;update()}
 start.onclick=run(async()=>{
  if(busy||!current())return
  busy=true;paused=false
  const locked=[...root.querySelectorAll('input,select,button')].filter(el=>!host.contains(el)&&!el.disabled)
  locked.forEach(el=>el.disabled=true)
  try{
   const options={assist,update,stop:()=>paused||!current(),cache:(digest,result)=>access('put',{expires:Date.now()+7*86400000,result},digest)}
   await knowledgeBatches.execute(jobs,options)
   if(!options.stop()&&$('#batchRecover').checked){
    const children=[]
    for(const j of [...jobs]){
     if(options.stop())break
     if(!j.result&&j.body.fragments.length>1&&j.error?.includes('未返回约定的提取清单')){
      const split=await knowledgeBatches.split(j,assist)
      const same=split.every(x=>x.url===j.url&&x.model===j.model&&JSON.parse(x.payload).messages[0].content===JSON.parse(j.payload).messages[0].content)
      if(!same||split.length!==2)continue
      await access('put',{split:true,expires:Date.now()+7*86400000},j.digest)
      children.push(...split)
     }
    }
    if(children.length&&!options.stop()){
     msg.textContent='正在拆分重试格式异常的批次…'
     await knowledgeBatches.execute(children,{...options,update:()=>{
      if(current())msg.textContent='拆分重试已完成 '+children.filter(x=>x.result).length+' / '+children.length
     }})
     if(current())await knowledgeBatches.panel(ctx)
    }
   }
  }finally{
   busy=false
   locked.forEach(el=>el.disabled=false)
   finish()
  }
 })
 finish()
 host.scrollIntoView({block:'nearest'})
}

globalThis.knowledgeBatches.split=async function(j,assist){
 const {fragments,columns,goal}=j.body
 return this.plan({doc:j.body,columns,goal,parts:fragments,limit:Math.ceil(fragments.length/2),assist})
}

globalThis.knowledgeBatches.review=function(ctx,r){
 const {root,esc,run,assets,edit,valid,parts,doc,kinds}=ctx
 const dst=root.querySelector('#createCandidates')
 const warnings=r.items.filter(i=>i.warning).length
 dst.innerHTML='<h3>合并结果 · '+r.items.length+' 项</h3>'+
  '<p>模型返回有效依据 '+r.aiCovered+' / '+parts.length+' 个片段 · 合并原列后覆盖 '+r.covered+' / '+parts.length+' · 待核对 '+warnings+' 项</p>'+
  '<p>同一语义项保留多处原文。关系与约束只作为语义说明。无依据的区块标为未定义。</p>'+
  (r.notes.length||r.missing.length?'<details><summary>差异与缺失 · '+(r.notes.length+r.missing.length)+'</summary>'+[...r.notes,...r.missing.map(x=>'未覆盖：'+x)].map(t=>'<p>'+esc(t)+'</p>').join('')+'</details>':'')+
  '<div class="toolbar"><button id="batchReview">仅查看待核对项</button><span id="batchSelected"></span><button class="primary" id="batchEditor">带入一个知识模型草稿</button></div>'
 const nodes=new Map()
 for(const k of kinds){
  const group=document.createElement('details'),list=r.items.filter(i=>i.target[1]===k)
  group.innerHTML='<summary>'+esc(k)+' · '+(list.length||'未定义')+'</summary>'
  for(const item of list){
   const line=document.createElement('div')
   line.style.cssText='padding:8px;border-bottom:1px solid #dae4f4'
   line.innerHTML='<label><input type="checkbox" '+(item.warning?'':'checked')+'> '+esc(item.target[0]||item.target[2])+'</label> <strong style="color:#945407">'+esc(item.warning)+'</strong>'+
    '<details><summary>查看 '+item.refs.length+' 处依据</summary>'+item.refs.map(x=>'<p>'+esc(x.location)+' · '+esc(x.ai?'AI 自动 · '+x.ai.reason+' · '+x.ai.trace:'按列提取')+'<br>'+esc(x.value)+'</p>').join('')+'</details>'
   group.append(line)
   nodes.set(item,line)
  }
  dst.append(group)
 }
 const chosen=()=>r.items.filter(i=>nodes.get(i).querySelector('input').checked)
 function count(){
  const selected=chosen(),used=new Set(selected.flatMap(i=>i.refs.map(x=>x.n)))
  dst.querySelector('#batchSelected').textContent='已选 '+selected.length+' 项 · 覆盖 '+used.size+' / '+parts.length+' 个片段'
 }
 for(const line of nodes.values())line.querySelector('input').onchange=count
 count()
 let only=false
 dst.querySelector('#batchReview').onclick=e=>{
  only=!only
  for(const [item,line] of nodes){line.hidden=only&&!item.warning;line.parentElement.open=only}
  e.currentTarget.textContent=only?'查看全部':'仅查看待核对项'
 }
 dst.querySelector('#batchEditor').onclick=run(async()=>{
  const title=root.querySelector('#createTitle').value.trim(),selected=chosen()
  if(!title||!selected.length)throw Error('请填写模型名称并选择候选。')
  const draft=knowledgeBatches.draft(selected,kinds,doc,title,root.querySelector('#createDomain').value.trim())
  const skipped=r.items.filter(x=>x.warning&&!selected.includes(x))
  draft.definition.evidence=doc.name+' v'+doc.version+' · 来源覆盖 '+new Set(draft.definition.sources.map(x=>x.n)).size+'/'+parts.length+' · 待核对未纳入 '+skipped.length+' 项 · 批次数 '+ctx.jobs.length
  await assets()
  if(valid()&&dst.isConnected&&dst.querySelector('#batchEditor'))edit('models',draft)
 })
 dst.scrollIntoView({block:'start'})
}
