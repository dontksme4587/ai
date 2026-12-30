// 通过知识库现有请求、表单和版本入口操作资料。原文仅按需加载。
window.knowledgeMaterials = function({$,esc,run,post,opt,state,modelBody,notice,reviewDocument,extractEntries,assist}) {
 const request=(action,body={})=>post('documents/'+action,body)
 const key=d=>({id:d.id,version:d.version})
 const label=d=>d.name+' · v'+d.version
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
 const title=t=>t?.filter(Boolean).join(' · ')||'条目'
 const button=(s,fn)=>{const b=document.createElement('button');b.textContent=s;b.onclick=run(fn);return b}
 const status=(t,bad=false)=>{const el=$('#rawStatus');el.className=bad?'notice error':'muted';el.textContent=t}
 const row=(el,html='')=>{const r=document.createElement('div');r.className='docrow';r.innerHTML=html;el.append(r);return r}
 let catalog=[],trash=[],canRecycle=false,canPublish=false,limit,fragmentLimit
 const current=d=>!catalog.some(x=>x.id===d.id&&x.version>d.version)
 function cards(el,items,card,empty) {
  el.replaceChildren()
  if(!items.length){el.innerHTML='<div class="empty">'+esc(empty)+'</div>';return}
  const more=button('展开更多',()=>paint())
  let start=0
  function paint(){
   more.remove()
   const next=items.slice(start,start+state.page)
   el.insertAdjacentHTML('beforeend',next.map(card).join(''))
   start+=next.length
   if(start<items.length){more.textContent='展开更多 · 剩余 '+(items.length-start);el.append(more)}
  }
  paint()
 }
 const input=$('#rawFile'),prior=$('#previousDoc'),panel=$('#materials'),queue=$('#queue')
 let files=[],jobs=[]
 const owners=$('#importOwners')
 const ownerIds=()=>state.selectedOwners(owners).map(s=>s.id)
 function setOwners(rows){
  const chosen=state.selectedOwners(owners)
  state.systems=rows||[]
  owners.innerHTML=state.ownerChoices(chosen)
 }
 $('#refreshSystems').onclick=run(async()=>{setOwners((await post('library/systems',{})).items);reset()})
 $('#ownerCancel').onclick=()=>$('#ownerDialog').close()
 $('#assignDocs').onclick=run(async()=>{
  const docs=selectedFiles().map(x=>x.doc)
  const dialog=$('#ownerDialog'),area=$('#editOwners'),error=$('#ownerError')
  setOwners((await post('library/systems',{})).items)
  area.innerHTML=state.ownerChoices(docs[0].systems.filter(s=>docs.every(d=>d.systems.some(x=>x.id===s.id))))
  $('#ownerInfo').textContent='将替换所选 '+docs.length+' 份资料的系统归属，保留原文、发布状态和历史版本。'
  error.textContent=''
  $('#ownerSave').onclick=run(async()=>{
   try{
    const systemIds=state.selectedOwners(area).map(s=>s.id)
    if(!systemIds.length)throw Error('请至少选择一个系统。')
    await request('assign',{systemIds,items:docs.map(d=>({...key(d),before:d.systems.map(s=>s.id)}))})
   }catch(e){error.textContent=e.message;return}
   dialog.close()
   await library()
   $('#reviewStatus').textContent='已更新 '+docs.length+' 份资料的归属系统。'
  })
  dialog.showModal()
 })
 const reset=()=>{
  jobs=[];queue.replaceChildren();$('#rawConfirm').checked=false;$('#rawCheck').hidden=true;status('')
 }
 function select(list){
  reset();files=Array.from(list)
  prior.disabled=files.length!==1
  if(prior.disabled)prior.value=''
  $('#fileHint').textContent=files.length?'已选 '+files.length+' 份':'或将文件拖到这里'
 }
 input.onchange=()=>select(input.files)
 owners.onchange=reset
 prior.onchange=()=>{
  reset()
  if(prior.value){
   const selected=JSON.parse(prior.value)
   const d=catalog.find(x=>x.id===selected.id&&x.version===selected.version)
   if(d)owners.innerHTML=state.ownerChoices(d.systems)
  }
 }
 owners.onchange=reset
 const drop=$('#dropFiles')
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('hover')}
 drop.ondragleave=()=>drop.classList.remove('hover')
 drop.ondrop=e=>{
  e.preventDefault();drop.ondragleave()
  if(panel.inert)return
  input.value='';select(e.dataTransfer.files)
 }
 async function payload(job){
  if(job.file.size>limit)throw Error('文件超过 '+limit+' 字节，请拆分。')
  const file=await new Promise((resolve,reject)=>{
   const r=new FileReader()
   r.onload=()=>resolve(r.result.split(',')[1])
   r.onerror=()=>reject(Error('无法读取文件'))
   r.readAsDataURL(job.file)
  })
  return {name:job.file.name,file,previous:job.previous}
 }
 function show(job){
  const {box,r}=job
  const ready=r.rows.filter(x=>x.ready)
  box.innerHTML='<div class="toolbar"><b>'+esc(job.file.name)+'</b><span>'+r.count+' 个片段 · 可生成草稿 '+ready.length+' 条</span><select aria-label="处理方式">'+
   (ready.length?opt('both','留存原文，发布时生成草稿'):'')+opt('raw','仅留存原文')+opt('skip','跳过',!!r.reparseVersion)+'</select></div>'
  job.mode=box.querySelector('select[aria-label="处理方式"]')
  if(r.warnings.length)row(box,esc(r.warnings.join(' '))).classList.add('docwarn')
  if(!r.rows.length)row(box,'未匹配目录结构，资料发布后可用 AI 提取草稿。')
  else{
   const details=document.createElement('details')
   details.innerHTML='<summary>查看识别结果并调整 · '+r.rows.length+' 项</summary>'
   details.open=!ready.length
   box.append(details)
   const list=row(details);list.className='candidateList'
   for(const x of r.rows){
    const line=row(list,'<label><input type="checkbox" '+(x.ready&&x.auto_selected?'checked':'')+(x.ready?'':' disabled')+'> '+esc([x.location,x.kind,x.name,x.technical,x.definition,x.status,x.certainty].filter(Boolean).join(' · '))+'</label>')
    line.querySelector('input').candidate=x
   }
   const toggle=button('全选可用项 / 取消',()=>{
    const boxes=[...list.querySelectorAll('input:enabled')]
    const next=boxes.some(x=>!x.checked)
    boxes.forEach(x=>x.checked=next)
    job.mode.value=next?'both':'raw'
   })
   if(ready.length)details.insertBefore(toggle,list)
   list.onchange=()=>job.mode.value=list.querySelector('input:checked')?'both':'raw'
   job.mode.onchange=()=>list.querySelectorAll('input:enabled').forEach(x=>x.checked=job.mode.value==='both')
   if(r.reparseVersion)job.mode.onchange()
  }
  job.progress=row(box)
 }
 $('#previewDoc').onclick=run(async()=>{
  reset()
  if(!ownerIds().length)return status('请先选择归属系统。',true)
  if(!files.length)return status('请选择文件。',true)
  panel.inert=true
  try{
   const seen=new Set()
   $('#rawCheck').hidden=false
   for(const file of files){
    const job={file,previous:prior.value?JSON.parse(prior.value):null,box:row(queue)}
    job.box.textContent=file.name+' · 预检中…'
    try{
     const r=job.r=await request('preview',{...await payload(job),systemIds:ownerIds()})
     if(seen.has(r.digest)){job.box.textContent=file.name+' · 本批次相同文件，仅处理一次';continue}
     if(r.matches?.length||job.previous){
      const choices=[...(r.matches||[])]
      if(job.previous&&!choices.some(x=>x.id===job.previous.id)){
       const d=catalog.find(x=>x.id===job.previous.id)
       choices.push({...d,reason:'已手动指定更新'})
      }
      job.box.textContent=file.name
      for(const d of choices)row(job.box,esc(label(d)+' · '+d.reason))
      const pick=row(job.box,'<select aria-label="重复资料处理">'+opt('skip','不小心重复上传，放弃')+
       choices.map(d=>opt(d.id,'作为新版，以此为准 · '+label(d))).join('')+
       (choices.some(d=>d.exact)?'':opt('new','不同资料，独立导入'))+'</select>').querySelector('select')
      job.mode=pick
      pick.onchange=()=>{job.previous=choices.map(key).find(x=>x.id===pick.value)||null}
      pick.onchange()
      job.progress=row(job.box)
      jobs.push(job);seen.add(r.digest);continue
     }
     if(!Array.isArray(r.rows))throw Error('请重启开发服务后重试。')
     show(job);jobs.push(job);seen.add(r.digest)
    }catch(e){job.box.textContent=file.name+' · 预检失败 · '+e.message;job.box.classList.add('docwarn')}
   }
   $('#archiveDoc').disabled=!jobs.length
   status('共 '+files.length+' 份，可导入 '+jobs.length+' 份。未保存。')
  }finally{panel.inert=false}
 })
 $('#archiveDoc').onclick=run(async()=>{
  if(jobs.length&&jobs.every(j=>j.done||j.mode.value==='skip')){
   reset();files=[];input.value='';$('#archiveDoc').disabled=true;$('#fileHint').textContent='或将文件拖到这里'
   return status('已放弃未导入文件，原资料未变。')
  }
  if(!$('#rawConfirm').checked)return status('请先确认允许留存。',true)
  if(!canPublish)return status('请先重启开发服务，加载资料发布功能后再导入。',true)
  const systemIds=ownerIds()
  if(!systemIds.length)return status("请选择归属系统。",true)
  const selected=jobs.filter(j=>!j.done&&j.mode.value!=='skip')
  if(!selected.length)return status('已放弃导入，未更改原资料。')
  panel.inert=true
  let saved=0,failed=0
  try{
   for(const job of selected){
    const {r,progress}=job
    progress.textContent='正在留存原件…'
    try{
     const entryLines=job.mode.value==='both'?[...job.box.querySelectorAll('input:checked')].map(x=>x.candidate.line):[]
     job.doc=await request('archive',{...await payload(job),systemIds,entryLines,confirmed:true,digest:r.digest,parser:r.parser,matches:r.matches,decision:job.previous?'update':job.mode.value==='new'?'new':undefined})
     saved++
     job.done=true;job.box.inert=true
     progress.textContent=job.doc.reused?'已复用原件，新增归属 '+job.doc.added.length+' 个':'原件已留存 · '+(entryLines.length?'发布时整理 '+entryLines.length+' 条内容':'仅留存原文')
    }catch(e){failed++;progress.textContent=(job.doc?'原件已留存，整理失败':'导入失败')+' · '+e.message}
   }
   status('本次留存 '+saved+' 份，请在下方发布。异常 '+failed+' 份。',!!failed)
   await library()
  }finally{panel.inert=false;$('#rawConfirm').checked=false}
 })
 const fileBoxes=()=>[...document.querySelectorAll('[data-select-file]')]
 const selectedFiles=()=>fileBoxes().filter(x=>x.checked)
 const published=d=>d.review==='已通过'
 function selection(){
  const files=fileBoxes(),chosen=selectedFiles(),selected=chosen.length
  const live=chosen.filter(x=>published(x.doc)).length
  $('#assignDocs').disabled=!selected||!Array.isArray(catalog[0]?.systems)
  $('#trashDocs').disabled=!selected||!canRecycle
  $('#selectFiles').disabled=!files.length
  $('#selectFiles').textContent=selected&&selected===files.length?'取消全选':'全选资料'
  $('#acceptDocs').disabled=!canPublish||selected===live
  $('#unpublishDocs').disabled=$('#generateDocs').disabled=!canPublish||!live
  $('#generateDocs').textContent=chosen.some(b=>b.doc.version>1)?'补生成 / 刷新条目':'补生成条目'
  $('#reviewCount').textContent='已选 '+selected+' / '+files.length+' 份。'+(!canPublish?'当前服务尚未更新，请重启开发服务并刷新。':
    '发布仅处理未发布资料，取消发布和补生成仅处理已发布资料。')
 }
 $('#selectFiles').onclick=()=>{
  const files=fileBoxes(),next=files.some(x=>!x.checked)
  files.forEach(x=>x.checked=next)
  selection()
 }
 async function refreshEntries(d,output,items){
  const todo=[...new Map(items.filter(x=>x.analyze).map(x=>[x.id,x])).values()]
  const summary=new Set(items.filter(x=>x.progress&&!x.analyze).map(x=>x.name+' · '+x.progress))
  if(todo.length){
   const ok=confirm(label(d)+' 有 '+todo.length+' 条知识需核对。允许向已配置的大模型发送其名称、定义、相关新旧原文和其他引用片段，生成修订草稿或废止建议？取消可稍后在资料发布区补生成。')
   if(!ok)return '暂未分析，旧知识继续生效'
   for(const x of todo){
    output.textContent='正在分析 · '+x.name
    try{
     const req={purpose:'knowledge_refresh',...key(d),entry:x.id}
     const preview=await assist({...req,action:'preview'})
     const result=await assist({...req,action:'send',confirmed:true,digest:preview.digest})
     summary.add(x.name+' · '+(result.draft?'已生成草稿 v'+result.draft:result.decision+' · '+result.reason))
    }catch(e){summary.add(x.name+' · 未完成，可重试或到知识目录处理 · '+e.message)}
   }
  }
  return [...summary].join(' / ')||'无待刷新的生效条目'
 }
 async function publishFiles(docs,action){
  const section=$('#library').parentElement,output=$('#reviewStatus'),messages=[]
  section.inert=true
  try{
   for(const d of docs){
    output.textContent='正在处理 '+d.name
    try{
     if(d.version>1&&action!=='unpublish'){
      const result=await request(action,{...key(d),before:d.review})
      try{messages.push(d.name+' · 已发布 · '+await refreshEntries(d,output,result.items))}
      catch(e){messages.push(d.name+' · 已发布，影响分析未完成 · '+e.message)}
      continue
     }
     const r=await request(action,{...key(d),before:d.review})
     const summary=action==='unpublish'?'已取消发布':(action==='publish'?'已发布，':'')+'新增 '+r.generated+' 条待发布内容，跳过 '+r.skipped+' 条'
     messages.push([d.name,summary,...(r.reasons||[]),r.warning].filter(Boolean).join(' · '))
    }catch(e){messages.push(d.name+' · '+e.message)}
   }
   output.textContent=messages.join(' / ')
   await library()

  }finally{section.inert=false;selection()}
 }
 for(const [id,action] of [['acceptDocs','publish'],['unpublishDocs','unpublish'],['generateDocs','generate']]){
  $('#'+id).onclick=async ev=>{
   const docs=selectedFiles().map(x=>x.doc).filter(d=>published(d)===(action!=='publish'))
   try{await run(()=>publishFiles(docs,action))(ev)}finally{selection()}
  }
 }
 async function previewTrash(dialog,docs){
  const ticket=dialog.preview=Symbol(),effect=$('#fileEffect'),proceed=$('#fileProceed')
  const valid=()=>dialog.open&&dialog.preview===ticket
  proceed.disabled=true
  effect.textContent='正在检查资料引用…'
  const eligible=[],lines=[...$('#fileNames').children]
  let failed=0
  for(const [i,d] of docs.entries()){
   if(!valid())return
   try{
    const result=await request('impact',key(d))
    if(!valid())return
    const refs=new Map(result.items.map(r=>[JSON.stringify([r.kind,r.id,r.version]),r]))
    if(!refs.size){
     lines[i].append(' · 未发现条目或模型引用')
     eligible.push(d)
     continue
    }
    const details=document.createElement('details'),summary=document.createElement('summary')
    details.append(summary)
    const counts=new Map()
    for(const r of refs.values()){
     const kind=({models:'知识模型',entries:'知识条目'})[r.kind]||'其他引用'
     counts.set(kind,(counts.get(kind)||0)+1)
     const item=document.createElement('div')
     item.textContent=kind+' · '+(r.name||r.id)+' v'+r.version
     details.append(item)
    }
    summary.textContent='无法删除 · '+[...counts].map(([k,n])=>k+' '+n+' 项').join('，')+'（查看引用）'
    lines[i].append(details)
    const entries=[...refs.values()].filter(r=>r.kind==='entries')
    for(const entry of entries){
     const link=document.createElement('a')
     link.href='/知识库.html?tab=catalog'
     link.textContent='前往知识目录：'+(entry.name||entry.id)+' · v'+entry.version
     link.target='_blank';link.rel='noopener'
     lines[i].append(link)
    }
   }catch(e){
    if(!valid())return
    failed++
    lines[i].append(' · 引用检查失败，请重试。'+e.message)
   }
  }
  if(eligible.length===docs.length){
   effect.textContent='全部版本将移入资料回收站，可恢复。提交时会再次检查引用和绑定。'
   proceed.disabled=false
   return
  }
  effect.textContent=(docs.length-eligible.length-failed)+' 份有引用，请先解除引用。'+(failed?failed+' 份检查失败，请重试。':'')+'本批尚未删除。'
  if(!eligible.length)return
  const choose=document.createElement('button')
  choose.type='button'
  choose.textContent='改选未引用的 '+eligible.length+' 份'
  choose.onclick=()=>{
   const ids=new Set(eligible.map(d=>d.id))
   dialog.close()
   fileBoxes().forEach(x=>x.checked=ids.has(x.doc.id))
   selection()
   confirmFiles(eligible,'trash')
  }
  effect.append(choose)
 }
 function confirmFiles(docs,action){
  const dialog=$('#fileConfirm'),deleting=action==='trash'
  const items=docs.map(d=>({...key(d),review:d.review}))
  $('#fileActionTitle').textContent=(deleting?'删除':'恢复')+' '+items.length+' 份资料？'
  $('#fileNames').replaceChildren()
  docs.forEach(d=>row($('#fileNames'),esc(label(d))))
  $('#fileEffect').textContent=deleting?'全部版本将移入资料回收站，可恢复。若存在引用，本批不会删除。':'恢复所有版本并保留原发布状态。'
  $('#fileCancel').onclick=()=>dialog.close()
  $('#fileProceed').textContent=deleting?'确认删除':'确认恢复'
  $('#fileProceed').onclick=run(async()=>{
   dialog.close()
   const section=$('#library').parentElement
   section.inert=true
   try{
    $('#reviewStatus').textContent='正在处理…'
    const r=await request(action,{items,confirmed:true})
    $('#reviewStatus').textContent=(deleting?'已移入回收站 ':'已恢复 ')+r.count+' 份资料。'
    await library()
   }catch(e){
    $('#reviewStatus').textContent=e.message
    throw e
   }finally{section.inert=false}
  })
  dialog.showModal()
  $('#fileCancel').focus()
  dialog.preview=null
  $('#fileProceed').disabled=false
  if(deleting)previewTrash(dialog,docs)
 }
 function confirmEmptyTrash(){
  if(!trash.length||!canRecycle)return
  const dialog=$('#fileConfirm')
  $('#fileActionTitle').textContent='清空资料回收站？'
  $('#fileNames').replaceChildren()
  row($('#fileNames'),'将永久删除 '+trash.length+' 份资料的原件、切片和审核记录。')
  $('#fileEffect').textContent='此操作不可恢复，若存在引用，服务会拒绝整批清空。'
  $('#fileCancel').onclick=()=>dialog.close()
  dialog.preview=null
  $('#fileProceed').disabled=false
  $('#fileProceed').textContent='确认清空'
  $('#fileProceed').onclick=run(async()=>{
   dialog.close()
   const section=$('#library').parentElement
   section.inert=true
   try{
    $('#reviewStatus').textContent='正在清空回收站…'
    const r=await request('purge',{confirmed:true})
    $('#reviewStatus').textContent='已永久删除 '+r.count+' 份资料。'
    await library()
   }catch(e){
    $('#reviewStatus').textContent=e.message
    throw e
   }finally{section.inert=false}
  })
  dialog.showModal()
  $('#fileCancel').focus()
 }
 $('#trashDocs').onclick=()=>confirmFiles(selectedFiles().map(x=>x.doc),'trash')
 $('#emptyTrash').onclick=confirmEmptyTrash
 async function list(){
  const r=await request('list')
  setOwners(r.systems)
  limit=r.limit;catalog=r.documents;canPublish=r.publication===true
  canRecycle=Array.isArray(r.trash);trash=canRecycle?r.trash:[];fragmentLimit=r.fragment_limit
  input.accept=r.formats.join(',')
  return catalog
 }
 async function download(d){
  const result=await request('download',key(d))
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(result.file),c=>c.charCodeAt(0))],{type:'application/octet-stream'}))
  a.download=result.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),0)
 }
 async function library(){
  $('#organize').hidden=true
  await list()
  const el=$('#library')
  el.replaceChildren()
  const last=prior.value
  $('#previousDoc').innerHTML=opt('','作为新资料')+catalog.filter(current).map(d=>opt(JSON.stringify(key(d)),'更新 '+label(d))).join('')
  if(last&&[...prior.options].some(x=>x.value===last))prior.value=last
  if(!catalog.length)row(el,'暂无已留存资料')
  for(const d of catalog){
   const line=document.createElement('div')
   line.style.cssText='display:flex;align-items:flex-start;gap:10px'
   el.append(line)
   if(current(d)){
    const box=document.createElement('input')
    box.type='checkbox'
    box.dataset.selectFile=''
    box.setAttribute('aria-label','选择 '+label(d))
    box.style.cssText='flex:none;width:17px;height:17px;margin:14px 0 0'
    box.doc=d
    box.onchange=selection
    line.append(box)
   }
   const item=document.createElement('details')
   item.style.cssText='flex:1;min-width:0;overflow-wrap:anywhere'
   item.dataset.doc=d.id
   item.innerHTML='<summary>'+esc(label(d))+' · '+esc(d.systems?.map(s=>s.name).join('、')||'未指定系统')+' · '+esc(!canPublish?'服务待更新':published(d)?'已发布':'待发布')+' · '+d.count+' 个片段 · '+(current(d)?'当前':'历史')+'</summary>'
   line.append(item)
   if(current(d)){
    const remove=button('删除',()=>confirmFiles([d],'trash'))
    remove.disabled=!canRecycle
    line.append(remove)
   }
   item.ontoggle=async()=>{
    if(!item.open||item.childElementCount>1)return
    const head=row(item,'<span class="muted">'+esc(d.created+' · SHA256 '+d.digest+' · '+d.warnings.join(' '))+'</span>')
    const impacts=document.createElement('div');item.append(impacts)
    head.append(button('下载原件',()=>download(d)),button('引用与影响',async()=>{
     const r=await request('impact',key(d))
     impacts.replaceChildren()
     if(!r.items.length)row(impacts,'暂无引用')
     for(const a of r.items){
      const line=row(impacts,esc([a.name,'v'+a.version,a.state,title(a.target),'原件 v'+a.source_version,a.location,a.progress||(a.review?'需复核':'')].join(' ')))
      if(a.kind==='entries'&&(a.review||a.progress))line.append(button('前往知识目录',()=>window.open('/知识库.html?tab=catalog&entry='+encodeURIComponent(a.id),'_blank','noopener')))
      line.append(button('查看版本',()=>window.open('/知识库.html?history='+encodeURIComponent(a.kind+'/'+a.id+'/versions/'+a.version),'_blank','noopener')))
     }
    }))
    if(current(d)){
     if(published(d)){
      head.append(button('按列生成草稿',()=>reviewDocument(key(d))))
      head.append(button('AI 生成草稿',()=>extractEntries(d,fragmentLimit)))
     }
     if(canPublish)head.append(button(published(d)?'取消发布':'发布',()=>publishFiles([d],published(d)?'unpublish':'publish')))
    }
    const viewer=document.createElement('div');item.append(viewer)
    browse(viewer,d)
   }
  }
  $('#fileTrash').hidden=!trash.length
  $('#fileTrash summary').textContent='资料回收站 · '+trash.length+' 份'
  $('#emptyTrash').disabled=!trash.length||!canRecycle
  $('#trashList').replaceChildren()
  for(const d of trash)row($('#trashList'),esc(label(d)+' · '+d.review)+' ').append(button('恢复',()=>confirmFiles([d],'restore')))
  selection()
 }
 function source(d,p,value,target=null){
  return {...key(d),name:d.name,n:p.n,location:p.location,value,target}
 }
 function browse(el,d,attach,action='引用片段'){
  el.innerHTML='<div class="toolbar"><input type="search" placeholder="搜索位置或原文"></div><div class="docresults"></div>'
  const input=el.querySelector('input'),out=el.lastChild
  let seq=0
  async function draw(page=0){
   const id=++seq
   out.textContent='正在读取…'
   try{
    const r=await request('parts',{...key(d),page,q:input.value})
    if(id!==seq)return
    out.replaceChildren()
    const bar=row(out,'共 '+r.total+' 个片段')
    if(page)bar.append(button('上一页',()=>draw(page-1)))
    if(r.total>(page+1)*r.size)bar.append(button('下一页',()=>draw(page+1)))
    for(const p of r.items){
     const item=row(out,'<b>'+esc(p.location)+'</b><span>'+esc(p.text)+'</span>')
     if(attach){
      const excerpt=document.createElement('input');excerpt.value=p.text;excerpt.title='保留要引用的原文片段'
      item.append(excerpt,button(action,()=>attach(d,p,excerpt.value)))
     }else if(current(d)){
      const link=document.createElement('a');link.href='/知识库.html?tab=catalog';link.textContent='前往知识目录处理 ↗';link.target='_blank';link.rel='noopener';item.append(link)
     }
    }
   }catch(e){out.textContent=e.message}
  }
  input.parentElement.append(button('查找',()=>draw()))
  input.onkeydown=e=>{if(e.key==='Enter')draw()}
  draw()
 }
 function semantic(el,d,choices,apply){
  el.replaceChildren()
  const box=row(el,'<strong>AI 语义提取</strong>仅选择允许发送的元数据。可缩短片段，预览后才可发送。')
  const fields=document.createElement('div');fields.className='semanticTargets'
  fields.innerHTML=choices.map((t,i)=>'<label><input type="checkbox" value="'+i+'"> '+esc(title(t))+'</label>').join(' ')
  box.append(fields)
  const picker=document.createElement('div'),selected=document.createElement('div'),output=document.createElement('div')
  el.append(picker,selected,output)
  const picks=new Map()
  output.className='semanticPreview'
  let sequence=0
  function invalidate(){sequence++;output.replaceChildren()}
  fields.onchange=invalidate
  const body=()=>({...key(d),purpose:'knowledge',fragments:[...picks.values()],
   targets:[...fields.querySelectorAll('input:checked')].map(x=>choices[x.value])})
  function summary(){
   invalidate()
   selected.replaceChildren()
   for(const [n,part] of picks){
    row(selected,esc('片段 '+n+' · '+part.text)).append(button('取消选择',()=>{picks.delete(n);summary()}))
   }
   selected.append(button('预览发送内容',async()=>{
    if(!picks.size||!body().targets.length)throw Error('请勾选目标并加入元数据片段。')
    invalidate()
    const seq=sequence,requestBody=body()
    output.textContent='正在生成预览…'
    let preview
    try{preview=await assist({...requestBody,action:'preview'})}
    catch(e){if(seq===sequence)output.textContent=e.message;return}
    if(seq!==sequence)return
    output.innerHTML='<b>'+esc(preview.url)+'</b><pre>'+esc(JSON.stringify(JSON.parse(preview.payload),null,2))+'</pre><label><input type="checkbox"> 我确认所选内容仅含允许外发的元数据</label>'
    const consent=output.querySelector('input')
    output.append(button('确认发送并提取',async()=>{
     if(!consent.checked)throw Error('请先确认发送范围。')
     if(seq!==sequence||!same(requestBody,body()))throw Error('所选内容已变化，请重新预览。')
     output.textContent='正在调用模型，候选不会自动保存…'
     let r
     try{r=await assist({...requestBody,action:'send',confirmed:true,digest:preview.digest})}
     catch(e){if(seq===sequence)output.textContent=e.message;return}
     if(seq!==sequence)return
     output.textContent='模型返回 '+r.items.length+' 项可核对建议 · 拒收 '+r.rejected+' 项 '+(r.diagnostic||'')+' · 调用号 '+r.trace
     for(const item of r.items){
      const line=row(output,'<div><strong>'+esc(title(item.target)+' ｜ '+item.ai.claim)+'</strong><p>'+esc(item.ai.reason)+'</p>原文片段 '+item.n+' · '+esc(item.value)+'</div>')
      line.append(button('核对并采纳',()=>{
       apply(item)
       line.lastChild.remove()
       line.append('已采纳，待保存')
      }))
     }
    }))
   }))
  }
  browse(picker,d,(_,part,text)=>{
   if(!text.trim()||!part.text.includes(text))throw Error('请选取原文中的连续片段。')
   if(!picks.has(part.n)&&picks.size>=fragmentLimit)throw Error('本次最多选择 '+fragmentLimit+' 个片段。')
   picks.set(part.n,{n:part.n,text});summary()
  },'加入发送范围')
  summary()
 }
 function citation(s){
  return '<details class="doccite"><summary>'+esc(title(s.target)+' ｜ '+label(s)+' ｜ '+s.location)+'</summary>'+(s.ai?'<p>AI 提取 · '+esc(s.ai.model+' · '+s.ai.trace)+'</p><b>'+esc(s.ai.claim)+'</b><p>'+esc(s.ai.reason)+'</p>':'')+'<p>'+esc(s.value)+'</p><button data-locate="'+esc(JSON.stringify({...key(s),n:s.n}))+'">查看原文</button><div></div></details>'
 }
 document.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-locate]')
  if(!btn)return
  const box=btn.nextElementSibling
  try{
   const r=await request('locate',JSON.parse(btn.dataset.locate))
   box.textContent=r.part.location+' ｜ '+r.part.text+' ｜ SHA256 '+r.document.digest
   box.append(button('下载原件',()=>download(r.document)))
  }catch(ex){box.textContent=ex.message}
 })
 const evidence=(e,model)=>structuredClone(model?e.definition?.sources||[]:(e.evidence||[]).map(x=>x.source).filter(Boolean))
 function history(e,model){return evidence(e,model).map(citation).join('')}

 function bind(e,model,dirty){
  const refs=evidence(e,model)
  let required=structuredClone(model?e.definition?.source_required||[]:[])
  const box=document.createElement('section')
  box.className='docpanel'
  box.innerHTML='<div class="row"><h3>资料依据</h3><span class="grow"></span><button class="selectDoc">'+(model?'按模型提取':'引用资料')+'</button></div><div class="docpins"></div><div class="docwork"></div>'
  $('#history').before(box)
  const pins=box.querySelector('.docpins'),work=box.lastChild
  box.addEventListener('renameAttribute',event=>{
   const [concept,old,next]=event.detail
   for(const t of [...required,...refs.filter(s=>!s.ai).map(s=>s.target)]){
    if(t[0]===concept&&t[1]==='属性'&&t[2]===old)t[2]=next
   }
   render()
  })
  box.addEventListener('renameConcept',event=>{
   const [old,next]=event.detail
   for(const t of [...required,...refs.filter(s=>!s.ai).map(s=>s.target)]){
    if(t[0]===old)t[0]=next
    if(t[1]==='关系'&&t[3]===old)t[3]=next
   }
   render()
  })
  function targets(){
   if(!model)return [null]
   const d=modelBody().definition
   return [...d.concepts.filter(x=>x.name).map(x=>[x.name,'概念','']),
    ...d.properties.filter(x=>x.name).map(x=>[x.concept,'属性',x.name]),
    ...d.relations.filter(x=>x.subject&&x.predicate&&x.object).map(x=>[x.subject,'关系',x.predicate,x.object])]
  }
  function render(){
   pins.replaceChildren()
   refs.forEach((s,i)=>{
    const r=row(pins,citation(s))
    if(!current(s))row(r,'<strong class="docwarn">资料已更新，需复核</strong>')
    r.append(button('移除依据',()=>{refs.splice(i,1);dirty();render()}))
   })
   for(const t of required){
    const r=row(pins,esc(title(t)+(refs.some(s=>same(s.target,t))?' · 已补齐':' · 发布前待补充')))
    r.append(button('取消必需',()=>{required=required.filter(x=>!same(x,t));dirty();render()}))
   }
  }
  render()
  if(refs.length)list().then(render).catch(ex=>notice(ex.message,true))
  function attach(d,p,value,t){
   if(!value.trim()||!p.text.includes(value))throw Error('请保留原文中的连续片段。')
   if(refs.some(s=>s.id===d.id&&s.version===d.version&&s.n===p.n&&s.value===value&&same(s.target,t)))throw Error('此依据已选用。')
   refs.push(source(d,p,value,t));dirty();render()
  }
  box.querySelector('.selectDoc').onclick=run(async()=>{
   const choices=targets()
   if(!choices.length)throw Error('请先填写一个概念或属性。')
   const docs=(await list()).filter(current)
   if(!docs.length)throw Error('请先在「导入与发布」留存资料。')
   render()
   work.innerHTML='<p class="muted">默认在本机按列名和文字匹配。选择 AI 语义提取后，只有确认发送才会调用模型。</p><div class="toolbar"><select aria-label="选择资料">'+docs.map((d,i)=>opt(i,label(d))).join('')+'</select><select aria-label="依据归属">'+choices.map((t,i)=>opt(i,title(t))).join('')+'</select></div><div></div><div></div>'
   const bar=work.querySelector('.toolbar'),[pick,target]=bar.children,results=bar.nextElementSibling,all=work.lastChild
   const selected=()=>docs[pick.value]
   const manual=()=>{
    const t=choices[target.value]
    browse(all,selected(),(d,p,v)=>attach(d,p,v,t))
   }
   if(model){
    bar.append(button('设为发布必需',()=>{
     const t=choices[target.value]
     if(!required.some(x=>same(x,t))){required.push(t);dirty();render()}
    }))
    const column=document.createElement('select');column.setAttribute('aria-label','手工指定资料列')
    bar.append(column)
    let seq=0
    async function extract(page=0){
     const id=++seq,d=selected(),t=choices[target.value],col=column.value
     results.textContent='正在提取…'
     const r=await request('parts',{...key(d),target:t,column:col,page})
     if(id!==seq)return
     column.innerHTML=opt('','自动匹配列')+r.columns.map(k=>opt(k,'指定列 · '+k,k===col)).join('')
     column.hidden=!r.columns.length
     results.replaceChildren()
     const info=row(results,r.total?'匹配 '+r.total+' 项 · 逐项核对':'<strong class="docwarn">待补充</strong>可指定资料列或从原文选择依据。')
     if(page)info.append(button('上一页',()=>extract(page-1)))
     if(r.total>(page+1)*r.size)info.append(button('下一页',()=>extract(page+1)))
     for(const p of r.items){
      const v=p.proposal
      const item=row(results,'<div><b>'+esc(v)+'</b> · '+esc(p.location)+'<br><span class="muted">'+esc(p.text)+'</span></div>')
      const existing=refs.filter(s=>same(s.target,t))
      if(existing.some(s=>s.id===d.id&&s.version===d.version&&s.n===p.n&&s.value===v)){row(item,'已选用');continue}
      if(existing.some(s=>s.value!==v))row(item,'<strong class="docwarn">与已选值不同，请核对</strong>')
      item.append(button('采纳依据',async()=>{attach(d,p,v,t);await extract(page)}))
     }
    }
    async function overview(){
     const id=++seq,d=selected()
     column.value='';column.hidden=true
     results.textContent='正在按概念、属性和关系提取…'
     const response=await request('proposals',{...key(d),targets:choices})
     if(id!==seq)return
     results.replaceChildren()
     response.groups.forEach(({target:t,items,count},i)=>{
      const attached=refs.filter(s=>same(s.target,t))
      const field=row(results,'<b>'+esc(title(t))+'</b><span>'+esc((attached.length?'已选 '+attached.length+' 项 · ':'')+(count?'匹配 '+count+' 项':attached.length?'本资料无新增匹配':'待补充'))+'</span>')
      field.append(button('逐项查看',async()=>{target.value=i;all.replaceChildren();await extract()}))
      for(const p of items){
       const value=p.proposal
       if(attached.some(s=>s.id===d.id&&s.version===d.version&&s.n===p.n&&s.value===value))continue
       const conflict=attached.some(s=>s.value!==value)
       const item=row(results,'<div><b>'+esc(value)+'</b> · '+esc(p.location)+'<br><span class="muted">'+esc(p.text)+'</span></div>')
       if(conflict)row(item,'<strong class="docwarn">与已选值不同，请核对</strong>')
       item.append(button('采纳依据',async()=>{attach(d,p,value,t);await overview()}))
      }
     })
    }
    bar.append(button('全部目标',overview))
    pick.onchange=run(async()=>{all.replaceChildren();await overview()})
    target.onchange=run(async()=>{all.replaceChildren();column.value='';await extract()})
    column.onchange=run(()=>extract())
    bar.append(button('查找原文',manual),button('AI 语义提取',()=>{
     const d=selected()
     semantic(all,d,targets(),item=>{
      if(!targets().some(t=>same(t,item.target)))throw Error('模型目标已调整，请重新提取。')
      if(refs.some(x=>same(x.target,item.target)&&x.id===item.id&&x.version===item.version&&x.n===item.n&&x.value===item.value))throw Error('相同依据已采纳。')
      if(!current(d))throw Error('资料有新版，请重新提取。')
      refs.push({...item,name:d.name,location:'片段 '+item.n})
      dirty();render()
     })
     all.scrollIntoView({block:'nearest'})
    }))
    await overview()
   }else{
    target.hidden=true;pick.onchange=manual;manual()
   }
  })
  return body=>{
   if(model)Object.assign(body.definition,{sources:refs,source_required:required})
   else for(const source of refs){
    const original=e.evidence?.find(x=>x.source&&same(x.source,source))
    body.evidence.push(original||{source,text:label(source)+' · '+source.location})
   }
   return body
  }
 }
 return {cards,library,bind,history,download}
}
