// One document version per proposal. No writes until the regular model editor saves.
window.createFromKnowledge=async function({api,post,run,notice,show,edit,assets,esc,opt}){
 const result=await post('documents/list',{})
 const docs=result.documents.filter(d=>d.review==='已通过'&&!result.documents.some(x=>x.id===d.id&&x.version>d.version))
 if(!docs.length)throw Error('请先在导入与发布中审核资料的最新版本。')
 const assist=b=>api('/api/brain/assist',{method:'POST',body:JSON.stringify(b)})
 show('从资料创建知识模型',`<section id="kmCreate">
 <div class="form"><label>已审核资料<select id="createDoc">${docs.map((d,i)=>opt(i,d.name+' · v'+d.version)).join('')}</select></label>
 <label>模型名称<input id="createTitle" required></label>
 <label>业务域（选填）<input id="createDomain"></label>
 <label>查找原文（留空查看全部）<input id="createSearch" type="search"></label></div>
 <div class="toolbar"><button id="createFind">查找</button><span id="createCount"></span></div>
 <div id="createParts"></div><div class="toolbar" id="createPages"></div>
 <details id="createFields"><summary>表格列对应 · 可调整</summary><div class="form"></div></details>
 <label>建模目标（选填）<input id="createGoal" maxlength="500" placeholder="描述希望提取的对象、术语或业务规则"></label>
 <details id="createConfig"><summary>模型接口设置 · 与平台共用</summary><div></div></details>
 <p class="muted" id="createState"></p>
 <div class="toolbar"><button id="createLocal">按列整理本页</button><button id="createAll">按列整理全部匹配行</button>
 <button id="createPreview">AI 提取勾选片段</button><button id="createAuto" class="primary">AI 自动建模 · 全部匹配片段</button></div>
 <div id="createSend"></div><div id="createCandidates"></div></section>`)
 const root=document.querySelector('#kmCreate'),$=s=>root.querySelector(s)
 $('#createConfig').ontoggle=async e=>{
  const area=$('#createConfig div')
  if(e.target.open&&!area.hasChildNodes())await mountAssist(area)
 }
 const limit=result.fragment_limit
 let doc,view,epoch=0,query=''
 const key=()=>({id:doc.id,version:doc.version})
 const msg=$('#createState')
 const clear=()=>{$('#createSend').replaceChildren();$('#createCandidates').replaceChildren()}
 const read=(page)=>post('documents/model-inputs',{...key(),page,q:query})
 const picked=()=>view?view.items.filter((x,i)=>$('#part'+i).checked):[]
 const roles={name:'业务名称',definition:'原文定义',term:'术语或别名',code:'技术标识',system:'来源范围'}
 async function load(page=0,reset=false){
  const id=++epoch
  clear()
  view=null
  $('#createParts').replaceChildren()
  $('#createPages').replaceChildren()
  $('#createCount').textContent='正在读取…'
  const r=await read(page)
  if(id!==epoch||!root.isConnected)return
  view=r
  $('#createCount').textContent='匹配 '+r.total+' 个片段 · 本页 '+r.items.length+' 个 · 每次 AI 最多 '+limit+' 个'
  $('#createParts').innerHTML='<div style="max-height:215px;overflow:auto">'+r.items.map((x,i)=>`<label style="display:block;padding:5px"><input type="checkbox" id="part${i}" ${i<limit?'checked':''}> <b>${esc(x.location)}</b> ${esc(x.text)}</label>`).join('')+'</div>'
  const pager=$('#createPages');pager.replaceChildren()
  for(const [label,n] of [['上一页',page-1],['下一页',page+1]]){
   if(n<0||n*r.size>=r.total)continue
   const el=document.createElement('button');el.textContent=label;el.onclick=run(()=>load(n));pager.append(el)
  }
  if(reset){
   $('#createFields .form').innerHTML=Object.entries(roles).map(([k,t])=>'<label>'+t+'<select data-col="'+k+'">'+opt('','不使用')+r.columns.map(c=>opt(c,c,c===r.suggestions[k])).join('')+'</select></label>').join('')
   $('#createFields').open=!!r.columns.length&&!r.suggestions.name
  }
  for(const el of [$('#createFields'),$('#createLocal'),$('#createAll')])el.hidden=!r.columns.length
  $('#createAll').hidden||=r.total<=r.items.length
  $('#createLocal').textContent='按列整理勾选行'
  msg.textContent='按列整理仅在本机处理。自动建模将处理全部匹配片段，单次提取只处理勾选项。确认发送前可逐批预览。'
 }
 async function switchDoc(){
  doc=docs[Number($('#createDoc').value)]
  $('#createTitle').value=doc.name.replace(/\.[^.]+$/,'')
  query=$('#createSearch').value=''
  $('#createFields .form').replaceChildren()
  $('#createSearch').disabled=$('#createFind').disabled=true
  const selected=doc
  try{await load(0,true)}
  finally{if(doc===selected)$('#createSearch').disabled=$('#createFind').disabled=false}
 }
 $('#createDoc').onchange=run(switchDoc)
 $('#createFind').onclick=run(()=>{query=$('#createSearch').value.trim();return load(0)})
 $('#createSearch').onkeydown=e=>{if(e.key==='Enter')$('#createFind').click()}
 root.oninput=e=>{
  if(e.target.closest('#createParts,#createFields,#createGoal,#createSearch')){epoch++;clear()}
 }
 function review(items,summary){
  const dst=$('#createCandidates')
  const groups=view.kinds.map(k=>[k,items.filter(x=>x.target[1]===k)])
  const counts=new Map(),indexes=new Map()
  items.forEach((x,i)=>{
   const key=JSON.stringify(x.target)
   counts.set(key,(counts.get(key)||0)+1)
   indexes.set(x,i)
  })
  const dup=x=>counts.get(JSON.stringify(x.target))>1
  dst.innerHTML='<h3>核对候选</h3><p>'+esc(summary)+'</p><p>同名候选需核对来源再勾选。映射、关系和约束作为语义说明，不自动启用取数或计算。</p>'+
   groups.map(([k,rows])=>'<details '+(rows.length?'open':'')+'><summary>'+esc(k)+' · '+(rows.length||'未定义')+'</summary>'+
   rows.map(x=>'<label style="display:block;padding:6px"><input type="checkbox" data-candidate="'+indexes.get(x)+'" '+(dup(x)||x.ai?'':'checked')+'> <b>'+esc(x.target[0]||x.target[2])+'</b> · '+esc(x.location)+' · '+(x.ai?'AI 自动':'按列整理')+(dup(x)?' · 同名待核对':'')+'<br>'+esc(x.ai?.reason||(x.definitionText?'原文定义：'+x.definitionText:''))+' <small>'+esc(x.value)+'</small></label>').join('')+'</details>').join('')+
   '<div class="toolbar"><button class="primary" id="createUse">将所选项带入模型编辑器</button><span>不会自动保存或发布</span></div>'
  $('#createUse').onclick=run(async()=>{
   const title=$('#createTitle').value.trim()
   if(!title)throw Error('请填写模型名称。')
   const sources=[...dst.querySelectorAll('[data-candidate]:checked')].map(el=>items[Number(el.dataset.candidate)])
   if(!sources.length)throw Error('请至少勾选一项候选。')
   const semantics={},concepts=[],seen=new Set()
   for(const s of sources){
    const [name,k,text]=s.target
    const mark=JSON.stringify(s.target)
    if(seen.has(mark))throw Error('同名候选请先选择一条明确依据：'+(name||text))
    seen.add(mark)
    if(k==='概念')concepts.push({name})
    else (semantics[k]??={local:[]}).local.push(text)
   }
   const id=epoch
   await assets()
   if(id!==epoch||!root.isConnected)return
   edit('models',{name:title,domain:$('#createDomain').value.trim(),origin:sources.some(s=>s.ai)?'AI辅助创建 · 人工确认':'资料按列整理 · 人工确认',
    definition:{concepts,semantics,sources,systems:doc.systems||[]}})
   document.querySelector('#semanticEditor').shadowRoot.querySelector('details').open=true
  })
  dst.scrollIntoView({block:'nearest'})
 }
 async function local(all){
  clear()
  if(!view)throw Error('请等待读取完成。')
  const id=epoch,cols=Object.fromEntries([...root.querySelectorAll('[data-col]')].map(el=>[el.dataset.col,el.value]))
  if(!cols.name){$('#createFields').open=true;throw Error('请在表格列对应中选择业务名称列。')}
  const keys=Object.values(cols).filter(Boolean)
  if(new Set(keys).size!==keys.length)throw Error('请为不同用途选择不同列。')
  if(cols.term&&cols.term===view.suggestions.definition)throw Error('定义列不能作为别名列。')
  const parts=all?[]:picked()
  if(all)for(let p=0;p*view.size<view.total;p++){
   const batch=await read(p)
   if(id!==epoch||!root.isConnected)return
   parts.push(...batch.items)
  }
  if(!parts.length)throw Error('请勾选原文。')
  const items=[]
  let skipped=0
  for(const part of parts){
   const get=k=>cols[k]?String(part.cells[cols[k]]??'').trim():''
   const name=get('name'),code=get('code'),scope=get('system')
   if(!name||name.length>500){skipped++;continue}
   function add(target){items.push({...key(),name:doc.name,n:part.n,location:part.location,value:part.text,definitionText:get('definition'),target})}
   add([name,'概念',''])
   for(const term of part.terms?.[cols.term]||[])if(term.length<=500&&part.text.includes(term))add(['','术语',term])
   const mapping=name+' → '+[scope,code].filter(Boolean).join(' · ')
   if(code&&mapping.length<=500)add(['','映射',mapping])
  }
  review(items,'本机整理 '+parts.length+' 行，跳过 '+skipped+' 行。业务名称仅作为概念候选，请核对粒度。')
 }
 $('#createLocal').onclick=run(()=>local(false))
 $('#createAll').onclick=run(()=>local(true))
 $('#createPreview').onclick=run(async()=>{
  clear()
  const id=epoch,parts=picked()
  if(!parts.length||parts.length>limit)throw Error('请勾选 1 至 '+limit+' 个片段。')
  const b={...key(),purpose:'knowledge',mode:'create',columns:Object.fromEntries([...root.querySelectorAll('[data-col]')].map(el=>[el.dataset.col,el.value])),goal:$('#createGoal').value.trim(),fragments:parts.map(({n,text})=>({n,text}))}
  let preview
  try{preview=await assist({...b,action:'preview'})}
  catch(e){
   if(id===epoch&&e.message.includes('启用模型'))$('#createConfig').open=true
   throw e
  }
  if(id!==epoch||!root.isConnected)return
  const dest=$('#createSend')
  dest.innerHTML='<h3>确认发送至 '+esc(preview.url)+'</h3><pre style="white-space:pre-wrap;max-height:240px;overflow:auto">'+esc(preview.payload)+'</pre><button class="primary">确认发送并提取</button>'
  dest.querySelector('button').onclick=run(async()=>{
   msg.textContent='正在提取候选，请勿重复提交…'
   let r
   try{r=await assist({...b,action:'send',confirmed:true,digest:preview.digest})}
   finally{msg.textContent='请核对候选和引用原文。'}
   if(id!==epoch||!root.isConnected)return
   dest.replaceChildren()
   review(r.items.map(x=>({...x,name:doc.name,location:parts.find(p=>p.n===x.n).location})),
     '已核对引文 '+r.items.length+' 项。'+(r.diagnostic||'')+' 调用号 '+r.trace)
  })
 })
 $('#createAuto').onclick=run(async()=>{
  clear()
  if(!view||!view.total)throw Error('请先选择有内容的资料。')
  if(query!==$('#createSearch').value.trim())throw Error('请先点击查找应用筛选。')
  if(!$('#createTitle').value.trim())throw Error('请填写模型名称。')
  const columns=Object.fromEntries([...root.querySelectorAll('[data-col]')].map(el=>[el.dataset.col,el.value]))
  const keys=Object.values(columns).filter(Boolean)
  if(new Set(keys).size!==keys.length)throw Error('请为不同用途选择不同列。')
  const id=epoch,parts=[],valid=()=>id===epoch&&root.isConnected&&document.querySelector('#dialog').open
  const goal=$('#createGoal').value.trim()
  msg.textContent='正在读取所有匹配片段…'
  for(let page=0;page*view.size<view.total;page++){
   const r=await read(page)
   if(!valid())return
   if(r.total!==view.total)throw Error('资料有变化，请重新读取。')
   parts.push(...r.items)
  }
  if(parts.length!==view.total)throw Error('读取数量不匹配，请重试。')
  const jobs=await knowledgeBatches.plan({doc,parts,limit,columns,goal,assist,progress:n=>{
   if(!valid())throw Error('已取消预览。')
   msg.textContent='正在核对发送范围 · 已预检 '+n+' 批'
  }})
  if(!valid())return
  await knowledgeBatches.panel({jobs,parts,columns,doc,kinds:view.kinds,assist,valid,root,esc,run,notice,assets,edit})
 })
 await switchDoc()
}
