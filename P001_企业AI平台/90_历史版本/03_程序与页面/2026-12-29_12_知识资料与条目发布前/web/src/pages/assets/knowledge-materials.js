// 通过知识库现有请求、表单和版本入口操作资料。原文仅按需加载。
window.knowledgeMaterials = function({$,esc,run,post,opt,state,edit,modelBody,notice,reviewDocument,refresh,assist}) {
 const request=(action,body={})=>post('documents/'+action,body)
 const key=d=>({id:d.id,version:d.version})
 const label=d=>d.name+' · v'+d.version
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
 const title=t=>t?.filter(Boolean).join(' · ')||'条目'
 const button=(s,fn)=>{const b=document.createElement('button');b.textContent=s;b.onclick=run(fn);return b}
 const status=(t,bad=false)=>{const el=$('#rawStatus');el.className=bad?'notice error':'muted';el.textContent=t}
 const row=(el,html='')=>{const r=document.createElement('div');r.className='docrow';r.innerHTML=html;el.append(r);return r}
 let catalog=[],trash=[],canRecycle=false,limit,fragmentLimit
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
 prior.onchange=reset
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
  box.innerHTML='<div class="toolbar"><b>'+esc(job.file.name)+'</b><span>'+r.count+' 个片段 · 可生成 '+ready.length+' 条草稿</span><select aria-label="处理方式">'+
   (ready.length?opt('both','原文留存 + 生成草稿'):'')+opt('raw','仅留存原文')+opt('manual','留存后手工整理')+opt('skip','跳过',!!r.reparseVersion)+'</select></div>'
  job.mode=box.querySelector('select')
  if(r.warnings.length)row(box,esc(r.warnings.join(' '))).classList.add('docwarn')
  if(!r.rows.length)row(box,'未匹配目录结构，留存后可选原文片段手动整理。')
  else{
   const details=document.createElement('details')
   details.innerHTML='<summary>查看识别结果并调整 · '+r.rows.length+' 项</summary>'
   box.append(details)
   const list=row(details);list.className='candidateList'
   for(const x of r.rows){
    const line=row(list,'<label><input type="checkbox" '+(x.ready?'checked':'disabled')+'> '+esc([x.location,x.kind,x.name,x.technical,x.definition,x.status].filter(Boolean).join(' · '))+'</label>')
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
  if(!files.length)return status('请选择文件。',true)
  panel.inert=true
  try{
   const seen=new Set()
   $('#rawCheck').hidden=false
   for(const file of files){
    const job={file,previous:prior.value?JSON.parse(prior.value):null,box:row(queue)}
    job.box.textContent=file.name+' · 预检中…'
    try{
     const r=job.r=await request('preview',await payload(job))
     if(r.reused||seen.has(r.digest)){
      job.box.textContent=file.name+' · 重复，已跳过。已留存资料可在下方重新整理。';continue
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
  if(!$('#rawConfirm').checked)return status('请先确认允许留存。',true)
  const selected=jobs.filter(j=>!j.done&&j.mode.value!=='skip')
  if(!selected.length)return status('没有待导入的文件。',true)
  panel.inert=true
  let saved=0,drafts=0,failed=0
  try{
   for(const job of selected){
    const {r,progress}=job
    progress.textContent='正在留存原件…'
    try{
     if(!job.doc){
      job.doc=await request('archive',{...await payload(job),confirmed:true,digest:r.digest,parser:r.parser,reparseVersion:r.reparseVersion})
      saved++
     }
     const picked=[...job.box.querySelectorAll('input:checked')].map(x=>x.candidate)
     let count=0
     if(job.mode.value==='both'&&picked.length){
      const document=key(job.doc)
      const pre=await post('import',{document})
      for(const x of picked){
       const actual=pre.rows.find(y=>y.line===x.line)
       if(!actual||['location','name','technical','definition','kind'].some(k=>actual[k]!==x[k]))throw Error('解析结果已变化，请重新整理。')
      }
      const result=await post('import',{document,batch:pre.batch,selected:picked.map(x=>x.line)})
      count=result.rows.filter(x=>x.id).length
      drafts+=count
      if(count!==picked.length){
       const errors=result.rows.filter(x=>!x.id&&picked.some(y=>y.line===x.line))
       row(job.box,esc(errors.map(x=>x.location+' '+x.status).join(' / '))).classList.add('docwarn')
       failed++
      }
     }
     job.done=true;job.box.inert=true
     progress.textContent='原件已留存 · 生成 '+count+' 条草稿，请在下方审核。'
    }catch(e){failed++;progress.textContent=(job.doc?'原件已留存，整理失败':'导入失败')+' · '+e.message}
   }
   status('本次留存 '+saved+' 份，生成草稿 '+drafts+' 条，异常 '+failed+' 份。',!!failed)
   await library();await refresh()
   for(const job of selected){
    if(job.done&&job.mode.value==='manual'){
     const detail=[...$('#library').querySelectorAll('details')].find(x=>x.dataset.doc===job.doc.id)
     if(detail)detail.open=true
    }
   }
  }finally{panel.inert=false;$('#rawConfirm').checked=false}
 })
 async function audit(docs,target){
  if(!docs.length)throw Error('请选择待审核资料。')
  const section=$('#library').parentElement,errors=[]
  section.inert=true
  try{
   for(const d of docs){
    try{await request('review',{...key(d),before:d.review,state:target})}
    catch(e){errors.push(d.name+' · '+e.message)}
   }
   $('#reviewStatus').textContent=target+' '+(docs.length-errors.length)+' 份。'+errors.join(' / ')
   await library()
  }finally{section.inert=false}
 }
 const reviewBoxes=()=>[...document.querySelectorAll('[data-review-file]')]
 const fileBoxes=()=>[...document.querySelectorAll('[data-select-file]')]
 const selectedFiles=()=>fileBoxes().filter(x=>x.checked)
 function selection(){
  const boxes=reviewBoxes(),files=fileBoxes(),selected=selectedFiles().length
  $('#trashDocs').disabled=!selected||!canRecycle
  $('#selectFiles').disabled=!files.length
  $('#selectFiles').textContent=selected&&selected===files.length?'取消全选资料':'全选资料'
  $('#allDocs').disabled=!boxes.length
  $('#acceptDocs').disabled=$('#rejectDocs').disabled=!selected||selected!==boxes.filter(x=>x.checked).length
  $('#allDocs').textContent=selected&&selected===boxes.length&&boxes.every(x=>x.checked)?'取消全选':'全选待审核资料'
  $('#reviewCount').textContent=!canRecycle?'已选 '+selected+' / '+files.length+' 份。当前服务不支持回收站，请重启开发服务后刷新。删除无需先审核。':
   (boxes.length?'可审核 '+boxes.length+' 份（含历史留存的当前版本）':'暂无待审核资料')+
   (selected?'，已选 '+selected+' 份'+($('#acceptDocs').disabled?'，含已处理资料，可一并申请删除':''):'')
 }
 function toggle(files){
  const choose=files.some(x=>!x.checked)||selectedFiles().length!==files.length
  fileBoxes().forEach(x=>x.checked=choose&&files.includes(x))
  selection()
 }
 $('#selectFiles').onclick=()=>toggle(fileBoxes())
 $('#allDocs').onclick=()=>toggle(reviewBoxes())
 for(const [id,target] of [['acceptDocs','已通过'],['rejectDocs','已驳回']]){
  $('#'+id).onclick=async ev=>{
   try{await run(()=>audit(reviewBoxes().filter(x=>x.checked).map(x=>x.doc),target))(ev)}
   finally{selection()}
  }
 }
 function confirmFiles(docs,action){
  const dialog=$('#fileConfirm'),deleting=action==='trash'
  const items=docs.map(d=>({...key(d),review:d.review}))
  $('#fileActionTitle').textContent=(deleting?'删除':'恢复')+' '+items.length+' 份资料？'
  $('#fileNames').replaceChildren()
  docs.forEach(d=>row($('#fileNames'),esc(label(d))))
  $('#fileEffect').textContent=deleting?'全部版本将移入资料回收站，可恢复。若存在引用，本批不会删除。':'恢复所有版本并保留原审核状态。'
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
 }
 $('#trashDocs').onclick=()=>confirmFiles(selectedFiles().map(x=>x.doc),'trash')
 async function list(){
  const r=await request('list')
  limit=r.limit;catalog=r.documents;canRecycle=Array.isArray(r.trash);trash=canRecycle?r.trash:[];fragmentLimit=r.fragment_limit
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
   const pending=current(d)&&['待审核','历史留存'].includes(d.review)
   const line=document.createElement('div')
   line.style.cssText='display:flex;align-items:flex-start;gap:10px'
   el.append(line)
   if(current(d)){
    const box=document.createElement('input')
    box.type='checkbox'
    box.dataset.selectFile=''
    if(pending)box.dataset.reviewFile=''
    box.setAttribute('aria-label','选择 '+label(d))
    box.style.cssText='flex:none;width:17px;height:17px;margin:14px 0 0'
    box.doc=d
    box.onchange=selection
    line.append(box)
   }
   const item=document.createElement('details')
   item.style.cssText='flex:1;min-width:0;overflow-wrap:anywhere'
   item.dataset.doc=d.id
   item.innerHTML='<summary>'+esc(label(d))+' · '+esc(d.review||'服务未返回状态')+' · '+d.count+' 个片段 · '+(current(d)?'当前':'历史')+'</summary>'
   line.append(item)
   if(current(d)){
    const remove=button('删除',()=>confirmFiles([d],'trash'))
    remove.disabled=!canRecycle
    line.append(remove)
   }
   item.ontoggle=async()=>{
    if(!item.open||item.childElementCount>1)return
    const head=row(item,'<span class="muted">'+esc(d.created+' · SHA256 '+d.digest+' · '+d.warnings.join(' '))+'</span>')
    head.append(button('下载原件',()=>download(d)),button('引用与影响',async()=>{
     const r=await request('impact',key(d))
     impacts.replaceChildren()
     if(!r.items.length)row(impacts,'暂无引用')
     for(const a of r.items){
      const line=row(impacts,esc([a.name,'v'+a.version,a.state,title(a.target),'原件 v'+a.source_version,a.location,a.review?'需复核':''].join(' ')))
      line.append(button('查看版本',()=>window.open('/知识库.html?history='+encodeURIComponent(a.kind+'/'+a.id+'/versions/'+a.version),'_blank','noopener')))
     }
    }))
    if(current(d)){
     head.append(button('批量整理为条目',()=>reviewDocument(key(d))))
     if(pending)head.append(button('审核通过',()=>audit([d],'已通过')),button('驳回',()=>audit([d],'已驳回')))
     else if(d.review==='已驳回')head.append(button('提交审核',()=>audit([d],'待审核')))
    }
    const impacts=row(item)
    if(d.version>1){
     async function compare(page=0){
      const diff=await request('changes',{...key(d),page})
      impacts.replaceChildren()
      const summary=row(impacts,'与 v'+(d.version-1)+' 比较 · '+Object.entries(diff.counts).map(([k,v])=>esc(k)+' '+v).join(' · '))
      if(page)summary.append(button('上一页',()=>compare(page-1)))
      if((page+1)*diff.size<diff.total)summary.append(button('下一页',()=>compare(page+1)))
      for(const x of diff.items){
       const lines=[x.before,x.after].map((p,i)=>p?'<span>'+(i?'新':'原')+' · '+esc(p.location+' ｜ '+p.text)+'</span>':'').join('')
       row(impacts,'<b>'+esc(x.status)+'</b>'+lines)
      }
     }
     head.append(button('与前版对比',()=>compare()))
    }
    const viewer=document.createElement('div');item.append(viewer)
    browse(viewer,d)
   }
  }
  $('#fileTrash').hidden=!trash.length
  $('#fileTrash summary').textContent='资料回收站 · '+trash.length+' 份'
  $('#trashList').replaceChildren()
  for(const d of trash)row($('#trashList'),esc(label(d)+' · '+d.review)+' ').append(button('恢复',()=>confirmFiles([d],'restore')))
  selection()
 }
 function source(d,p,value,target=null){
  return {...key(d),name:d.name,n:p.n,location:p.location,value,target}
 }
 async function create(d,p){
  const c=p.cells
  const kind=Object.keys(state.kinds).find(k=>state.kinds[k]===c['知识类型'])||'document'
  const old=c['技术名称']?(await request('existing',{...key(d),n:p.n})).entry:null
  const evidence={text:p.location,source:source(d,p,p.text)}
  if(old){
   if(old.evidence.some(x=>x.source?.id===d.id&&x.source.version===d.version&&x.source.n===p.n))return edit('entries',old)
   edit('entries',{...old,evidence:[...old.evidence,evidence]})
   notice('已有同标识条目，已附上新依据供核对。原定义未改动，请核对后保存。')
   return
  }
  edit('entries',{kind,preferred_name:c['标准名称']||p.topic||d.name,technical_name:c['技术名称'],
   module:c['模块'],domain:c['业务域'],system_name:c['系统'],product_version:c['产品版本'],
   definition:c['定义']||p.text,aliases:(c['别名']||'').split(/[,，]/).filter(Boolean),origin:'资料提取',evidence:[evidence]})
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
     }else if(current(d))item.append(button('整理为条目',()=>create(d,p)))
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
   if(!docs.length)throw Error('请先在「导入与审核」留存资料。')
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
   else body.evidence.push(...refs.map(source=>({source,text:label(source)+' · '+source.location})))
   return body
  }
 }
 return {cards,library,bind,history,download}
}
