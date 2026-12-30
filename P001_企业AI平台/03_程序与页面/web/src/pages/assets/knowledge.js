(()=>{
 const $=s=>document.querySelector(s), state={tab:'system',entries:[],models:[],sources:[],assets:[],links:[],kinds:{}}
 const api=async(path,opts={})=>{const r=await fetch(path,{headers:{'Content-Type':'application/json'},...opts});const b=await r.json();if(!r.ok)throw new Error([b.error?.message||'请求失败',...(b.error?.details?.errors||[]).map(x=>x.path+' '+x.message)].join(' · '));return b}
 const notice=(msg,error=false)=>{const n=$('#contentDrawer').open?$('#contentAlert'):$('#dialog').open?$('#alert'):$('#notice');n.textContent=msg;n.className='notice'+(error?' error':'');n.hidden=!msg}
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
 function evidenceLabel(e){const xs=e.evidence||[];if(!xs.length)return '依据待补充';const kinds=[...new Set(xs.map(x=>x.type||(x.source?'原文资料':'人工说明')))];return kinds.join('、')+' · '+xs.length+'条'}
 function entryCard(e){const status=['草稿','待审核','已驳回','已停用'].includes(e.state)?'待发布':e.state,certainty=e.generation;return `<article class="card" data-entry="${esc(e.id)}"><div class="row"><h3>${esc(e.preferred_name)}</h3><span class="grow"></span>${certainty?'<span class="badge '+(certainty==='确定性工具生成'?'green':'orange')+'">'+esc(certainty)+'</span>':''}<span class="badge ${e.state==='已发布并启用'?'green':e.state==='草稿'?'orange':''}">${esc(status)}</span></div><div class="meta">${esc(state.kinds[e.kind])} · ${esc(e.technical_name||'无技术名')}<br>${e.systems?.length?'资料归属 · '+esc(e.systems.map(s=>s.name).join('、'))+'<br>':''}适用系统 · ${esc(e.system_name||'未限定系统')} · ${esc(e.module||'未分模块')} · v${e.version_no}</div><p>${esc(e.definition||'暂无定义')}</p><div class="card-foot"><span class="muted">依据：${esc(evidenceLabel(e))}</span><button type="button" class="link-button" data-entry-view="${esc(e.id)}">查看详情</button></div></article>`}
 function sourceCard(t){const fields=t.fields||[];return `<article class="source-card"><div class="row"><b>${esc(t.table_name)}</b><span class="grow"></span><span class="badge">${esc(t.source_name||t.kind||'来源')}</span><button data-source-entry="${esc(t.id)}">登记语义条目</button></div><div class="meta">${esc(t.origin)} · ${fields.length} 个字段 · ${esc(t.mapping_status||'未核验')}</div><div class="field-list">${fields.map(f=>`<div class="field"><code>${esc(f.technical_name)}</code><span>${esc([f.label||'未填写说明',f.field_type,f.source_key?'主键':''].filter(Boolean).join(' · '))}</span></div>`).join('')||'<span class="muted">暂无字段元数据</span>'}</div></article>`}
 const graphLink=x=>x.published_at?`<a target="_blank" rel="noopener" href="/知识库.html?model=${encodeURIComponent(x.id)}&amp;rev=${encodeURIComponent(x.version_no)}">模型画布 ↗</a>　<a target="_blank" rel="noopener" href="/知识图谱.html?knowledge=${encodeURIComponent(x.id)}&amp;v=${encodeURIComponent(x.version_no)}#browse">查看知识图谱 ↗</a>`:''
let modelView='card',selectedModel='',catalogRelation=false
let directoryObserver
function relationDirectory(el,result,params){
 const items=result.items
 const categories=['确定性工具生成','大模型解析']
 const sourceKey=ev=>ev.source?.id||ev.file||ev.title||'未指定资料'
 let totals
 async function countCategories(){
  const counts=new Map(),seen=new Set()
  for(let page=0;page*result.size<result.total;page++){
   if(!wrap.isConnected)return counts
   const data=page===result.page?result:await paged('entries',{...params,page})
   if(data.total!==result.total||page!==data.page)throw Error('目录已变化，请刷新')
   for(const e of data.items){
    if(seen.has(e.id))throw Error('目录已变化，请刷新')
    seen.add(e.id)
    for(const key of new Set((e.evidence||[]).map(sourceKey))){
     if(!counts.has(key))counts.set(key,{total:0,by:new Map()})
     const group=counts.get(key)
     group.total++
     group.by.set(e.generation,(group.by.get(e.generation)||0)+1)
    }
   }
  }
  if(seen.size!==result.total)throw Error('目录已变化，请刷新')
  return counts
 }
 const percent=new Intl.NumberFormat('zh-CN',{style:'percent',maximumFractionDigits:2})

 el.dataset.view='relation';el.replaceChildren()
 const sources=new Map(),certaintyOf=e=>e.generation
 for(const e of items){
  for(const ev of (e.evidence||[])){const s=ev.source||{};const key=s.id||ev.file||ev.title||'未指定资料';if(!sources.has(key))sources.set(key,{key,name:s.name||ev.file||ev.title||'来源资料',location:ev.location||''})}
 }
 const wrap=document.createElement('div');wrap.className='knowledge-network';const controls=document.createElement('div');controls.className='knowledge-network-controls';controls.innerHTML='<button type="button">−</button><button type="button">100%</button><button type="button">125%</button><button type="button">150%</button><button type="button">全屏</button>';el.append(controls)
 const setZoom=z=>{wrap.style.zoom=z;draw();controls.querySelectorAll('button')[1].textContent=Math.round(z*100)+'%'};controls.querySelectorAll('button')[0].onclick=()=>setZoom(Math.max(.75,(parseFloat(wrap.style.zoom)||1)-.125));controls.querySelectorAll('button')[1].onclick=()=>setZoom(1);controls.querySelectorAll('button')[2].onclick=()=>setZoom(1.25);controls.querySelectorAll('button')[3].onclick=()=>setZoom(1.5);controls.querySelectorAll('button')[4].onclick=()=>wrap.requestFullscreen?.()
 const left=document.createElement('div'),mid=document.createElement('div'),right=document.createElement('div'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 left.className=mid.className=right.className='knowledge-network-column';left.innerHTML='<h3>来源资料</h3>';mid.innerHTML='<h3>归属系统</h3>';right.innerHTML='<h3>内容条目</h3>'
 const entryNodes=[]
 let sourceNode,categoryNode
 mid.innerHTML='<h3>条目分类</h3><div class="muted">先选择资料</div>'
 for(const s of sources.values()){const n=document.createElement('button');n.className='knowledge-network-node source';n.innerHTML=esc(s.name)+'<small>'+esc(s.location||'原文依据')+' · 归属系统：'+esc((items.find(e=>(e.evidence||[]).some(ev=>(ev.source||{}).id===s.key))?.systems||[]).map(x=>x.name).join('、')||'未指定')+'</small>';n.onclick=()=>{sourceNode=n;categoryNode=null;mid.replaceChildren();const h=document.createElement('h3');h.textContent='条目分类';mid.append(h);for(const certainty of categories){const b=document.createElement('button');b.className='knowledge-network-node system';b.textContent=certainty
  const ratio=document.createElement('strong')
  ratio.style.cssText='float:right;color:#205fb3;font-variant-numeric:tabular-nums'
  ratio.textContent='…'
  b.append(ratio)
  totals??=countCategories()
  totals.then(counts=>{
   if(!b.isConnected)return
   const group=counts.get(s.key)
   const count=group.by.get(certainty)||0
   ratio.textContent=percent.format(count/group.total)
   b.title=certainty+' '+count+' / '+group.total+' 条（当前筛选，全部页）'
   draw()
  }).catch(()=>{totals=null;ratio.textContent='—';b.title='统计失败，请重新选择资料'})
  b.onclick=()=>{
   categoryNode=b
   entryNodes.forEach(({e,n:x})=>x.hidden=!(certaintyOf(e)===certainty&&(e.evidence||[]).some(ev=>sourceKey(ev)===s.key)))
   draw()
  };mid.append(b)}
  entryNodes.forEach(({n:x})=>x.hidden=true)
  draw()
 };left.append(n)}
 for(const e of items){const certainty=certaintyOf(e);const n=document.createElement('button');n.className='knowledge-network-node entry';n.hidden=true;n.innerHTML=esc(e.preferred_name)+'<small>'+esc((state.kinds[e.kind]||e.kind)+(certainty?' · '+certainty:'')+' · v'+e.version_no)+'</small>';right.append(n);entryNodes.push({e,n})}
 wrap.append(left,mid,right);el.append(wrap)
 svg.classList.add('knowledge-network-lines');wrap.prepend(svg)
 svg.style.cssText='width:100%;height:100%'
 svg.setAttribute('aria-hidden','true')
 function draw(){
  svg.replaceChildren()
  if(!sourceNode)return
  const bounds=svg.getBoundingClientRect()
  if(!bounds.width||!bounds.height)return
  svg.setAttribute('viewBox',[0,0,bounds.width,bounds.height].join(' '))
  function connect(from,to){
   const a=from.getBoundingClientRect(),b=to.getBoundingClientRect()
   const x=a.right-bounds.left,y=a.top+a.height/2-bounds.top
   const end=b.left-bounds.left,cy=b.top+b.height/2-bounds.top
   const midX=(x+end)/2
   const line=document.createElementNS(svg.namespaceURI,'path')
   line.setAttribute('d',`M ${x} ${y} H ${midX} V ${cy} H ${end}`)
   line.setAttribute('class','knowledge-network-edge')
   svg.append(line)
  }
  for(const node of mid.querySelectorAll('button'))connect(sourceNode,node)
  if(categoryNode)for(const {n} of entryNodes)if(!n.hidden)connect(categoryNode,n)
 }
 directoryObserver=new ResizeObserver(draw)
 for(const node of [wrap,left,mid,right,...left.querySelectorAll('button'),...right.querySelectorAll('button')])directoryObserver.observe(node)
}
const modelStats=m=>Object.entries(m.sections||{}).map(([k,n])=>k+' '+n).join(' · ')+' · 属性 '+(m.counts?.properties||0)+' · 引用 '+(m.cross_refs||0)
const draftButton=m=>m.state==='草稿'?'<button class="primary" data-open-draft="'+esc(m.id)+'">画布编辑</button>':graphLink(m)
 function modelCard(m){return `<article class="card" data-model="${esc(m.id)}"><div class="row"><h3>${esc(m.name)}</h3><span class="grow"></span><span class="badge ${m.state==='已发布并启用'?'green':m.state==='草稿'?'orange':''}">${esc(m.state)}</span></div><div class="meta">${esc(m.domain||'未指定业务域')} · v${m.version_no}</div><p>${esc(modelStats(m))}</p>${draftButton(m)}</article>`}
 function relationText(s){
  if(!s?.pairs?.length)return ''
  return [s.join,s.cardinality,s.grain,...s.pairs.map(p=>p.join(' = '))].join(' · ')
 }
 function relationFields(s={}){
  const options=(ar,v)=>opt('','请选择')+(ar||[]).map(x=>opt(x,x,x===v)).join('')
  return `<div class="full" id="relationFields" hidden><h3>表间关联</h3><div class="form">
  <label>连接方式<select id="joinType">${options(state.joinTypes,s.join)}</select></label>
  <label>关联基数<select id="joinCard">${options(state.cardinalities,s.cardinality)}</select></label>
  <label class="full">适用粒度<input id="joinGrain" value="${esc(s.grain)}"></label>
  <label class="full">关联字段对<textarea id="joinPairs" placeholder="左表.字段=右表.字段，每行一对">${esc((s.pairs||[]).map(p=>p.join('=')).join('\n'))}</textarea></label>
  <small class="full">表的方向和字段顺序固定。登记依据后，使用前仍需核验源系统字典。</small></div></div>`
 }
 function entryForm(e={}){return `<div class="form"><label>知识类型<select id="fKind">${Object.keys(state.kinds).map(x=>`<option value="${x}" ${e.kind===x?'selected':''}>${esc(state.kinds[x])}</option>`).join('')}</select></label><label>标准名称<input id="fName" value="${esc(e.preferred_name)}" required></label><label>技术名称<input id="fTechnical" value="${esc(e.technical_name)}" placeholder="如 EKKO.EBELN"></label><label>系统<input id="fSystem" value="${esc(e.system_name)}" placeholder="如 S4H"></label><label>模块<input id="fModule" value="${esc(e.module)}" placeholder="如 MM"></label><label>业务域<input id="fDomain" value="${esc(e.domain)}"></label><label>产品版本<input id="fProduct" value="${esc(e.product_version)}"></label><label>生效日期<input id="fFrom" type="date" value="${esc(e.valid_from)}"></label><label>失效日期<input id="fTo" type="date" value="${esc(e.valid_to)}"></label>${relationFields(e.relation_spec)}<label class="full">别名<input id="fAliases" value="${esc((e.aliases||[]).join('，'))}" placeholder="多个别名用逗号分隔"></label><label class="full">定义<textarea id="fDefinition">${esc(e.definition)}</textarea></label><label class="full">依据说明<textarea id="fEvidence" placeholder="填写来源文件、SAP字典或章节定位">${esc((e.evidence||[]).filter(x=>!x.source).map(x=>x.text||JSON.stringify(x)).join('\n'))}</textarea></label></div>${actions(e)}`}
 function entryBody(){
  const relation=$('#fKind').value==='relation'
  if(relation&&!state.joinTypes)throw Error('开发服务尚未更新，请重启后再保存关联规则。')
  return {relation_spec:relation?{join:$('#joinType').value,cardinality:$('#joinCard').value,grain:$('#joinGrain').value,pairs:$('#joinPairs').value}:{},product_version:$('#fProduct').value,valid_from:$('#fFrom').value,valid_to:$('#fTo').value,kind:$('#fKind').value,preferred_name:$('#fName').value,technical_name:$('#fTechnical').value,system_name:$('#fSystem').value,module:$('#fModule').value,domain:$('#fDomain').value,aliases:$('#fAliases').value,definition:$('#fDefinition').value,evidence:$('#fEvidence').value?$('#fEvidence').value.split('\n').map(text=>({text})):[]}}

const post=(key,b)=>api('/api/knowledge/'+key,{method:'POST',body:JSON.stringify(b)})
const opt=(v,t,sel=false)=>`<option value="${esc(v)}" ${sel?'selected':''}>${esc(t)}</option>`
const run=fn=>async ev=>{
 const el=ev.currentTarget
 el.disabled=true
 try{notice('');await fn(ev)}catch(e){notice(e.message,true)}finally{if(el.id!=='commit'||document.querySelector('#batch input:not(:disabled)'))el.disabled=false}
}
state.ownerChoices=(chosen=[])=>state.systems?.length?state.systems.map(s=>'<label><input type="checkbox" data-owner value="'+esc(s.id)+'" '+(chosen.some(x=>x.id===s.id)?'checked':'')+'> '+esc(s.name)+'</label>').join(''):'请先在配置管理 → 基础配置 → 归属系统中新增系统。'
state.selectedOwners=el=>[...el.querySelectorAll('[data-owner]:checked')].map(x=>state.systems.find(s=>s.id===x.value)).filter(Boolean)
const materials=window.knowledgeMaterials({$,esc,run,post,opt,state,edit,modelBody,notice,reviewDocument,removeEntries,refresh:()=>showEntries('pending'),assist:body=>api('/api/brain/assist',{method:'POST',body:JSON.stringify(body)})})
const system=window.knowledgeSystem({$,esc,opt,run,notice,api,post,pager,materials,state})
const canvas=window.knowledgeCanvas({$,esc,run,api,notice,system,pager,post,linkTo:x=>linkTo(x)})
$('#sourceLookup').onclick=run(()=>system.passages())
$('#routeKnowledge').onclick=run(()=>canvas.route())
const filters={bySystem:['system_name','系统'],byModule:['module','模块'],byDomain:['domain','业务域'],byState:['state','状态']}
const pin=a=>JSON.stringify([a.asset_type,a.asset_id,String(a.version)])
const assetName=a=>[state.types[a.asset_type],a.name||a.asset_id,a.title,a.system,'v'+a.version].filter(Boolean).join(' · ')
const linkTo=a=>{
 const id=encodeURIComponent(a.asset_id),v=encodeURIComponent(a.version)
 if(a.asset_type==='source')return '<a target="_blank" rel="noopener" href="/数据接入.html">'+esc(assetName(a))+' ↗</a>'
 if(['entry','knowledge'].includes(a.asset_type))return `<button data-hist="${a.asset_type==='entry'?'entries':'models'}/${id}/versions/${v}">${esc(assetName(a))}</button>`
 const url=['business','data'].includes(a.asset_type)?`/${a.asset_type==='data'?'数据':'业务'}对象管理.html?maintain=${id}&knowledgeVersion=${v}`:`/模型目录.html?knowledgeRef=${id}&v=${v}#${a.asset_type==='metric'?'metric':'business'}`
 return `<a target="_blank" rel="noopener" href="${url}">${esc(assetName(a))} ↗</a>`
}
const paged=(kind,params={})=>post('pages/'+kind,params)
const versions=new Map()
const catalogParams=()=>({q:$('#search').value,filters:{kind:$('#kind').value,...Object.fromEntries(Object.entries(filters).map(([control,[key]])=>[key,$('#'+control).value]))}})
const catalogChosen=new Map()
function catalogCount(){
 const active=[...catalogChosen.values()].filter(x=>x.state==='已发布并启用').length
 $('#catalogCount').textContent='已选 '+catalogChosen.size+' 条，已发布 '+active+' 条'
 $('#catalogOff').disabled=!active
 $('#catalogDelete').disabled=!catalogChosen.size
 $('#catalogClear').disabled=!catalogChosen.size
}
function clearCatalog(){
 catalogChosen.clear()
 $('#entries').querySelectorAll('[data-catalog-check]').forEach(x=>x.checked=false)
 catalogCount()
}
function bindCatalog(result,params){
 const panel=$('#catalogActions')
 panel.hidden=catalogRelation
 if(catalogRelation)return
 const boxes=[]
 for(const card of $('#entries').querySelectorAll('[data-entry]')){
  const e=result.items.find(x=>x.id===card.dataset.entry)
  if(!e)continue
  const item={...entryItem(e),state:e.state}
  const old=catalogChosen.get(e.id)
  if(old&&(old.version!==item.version||old.revision!==item.revision||old.state!==item.state))catalogChosen.delete(e.id)
  const box=document.createElement('input')
  box.type='checkbox'
  box.dataset.catalogCheck=e.id
  box.setAttribute('aria-label','选择 '+e.preferred_name)
  box.style.cssText='width:18px;height:18px;flex:none;cursor:pointer'
  box.checked=catalogChosen.has(e.id)
  box.onclick=ev=>ev.stopPropagation()
  box.onchange=()=>{
   if(box.checked)catalogChosen.set(e.id,item)
   else catalogChosen.delete(e.id)
   catalogCount()
  }
  card.querySelector('.row').prepend(box)
  boxes.push(box)
 }
 catalogCount()
 $('#catalogPage').disabled=!boxes.length
 $('#catalogPage').onclick=()=>{
  const next=boxes.some(x=>!x.checked)
  for(const x of boxes){x.checked=next;x.onchange()}
 }
 $('#catalogAll').disabled=!result.total
 $('#catalogAll').textContent='全选筛选结果（'+result.total+' 条）'
 $('#catalogAll').onclick=run(async()=>{
  const parent=panel.parentElement
  parent.inert=true
  try{
   const all=new Map()
   for(let page=0;page*result.size<result.total;page++){
    const r=await paged('entries',{...params,page})
    if(r.total!==result.total||r.page!==page)throw Error('目录已变化，请刷新后重选。')
    for(const e of r.items)all.set(e.id,{...entryItem(e),state:e.state})
   }
   if(all.size!==result.total||result.items.some(e=>all.get(e.id)?.revision!==e.updated_at||all.get(e.id)?.state!==e.state))throw Error('目录已变化，请刷新后重选。')
   clearCatalog()
   for(const [id,item] of all)catalogChosen.set(id,item)
   boxes.forEach(x=>x.checked=true)
   catalogCount()
  }finally{parent.inert=false}
 })
}
$('#catalogClear').onclick=clearCatalog
$('#catalogDelete').onclick=run(()=>removeEntries([...catalogChosen.values()],undefined,count=>{
 clearCatalog()
 $('#catalogStatus').textContent='已删除 '+count+' 条内容条目。'
}))
$('#catalogOff').onclick=run(async()=>{
 const rows=[...catalogChosen.values()].filter(x=>x.state==='已发布并启用')
 const skipped=catalogChosen.size-rows.length
 if(!rows.length||!window.confirm('确认取消发布 '+rows.length+' 条？另有 '+skipped+' 条非已发布条目不处理。被模型引用的条目将保留。'))return
 const parent=$('#catalogActions').parentElement,out=$('#catalogStatus'),failures=[]
 parent.inert=true
 try{
  for(const [i,x] of rows.entries()){
   out.textContent='正在取消发布 '+(i+1)+' / '+rows.length
   try{await post('entries/'+x.id+'/unpublish',{revision:x.revision,version:x.version})}
   catch(e){failures.push(x.name+' · '+e.message)}
  }
  out.textContent='已取消发布 '+(rows.length-failures.length)+' 条，跳过 '+skipped+' 条，失败 '+failures.length+' 条。'+failures.join(' / ')
  clearCatalog()
  await load()
 }finally{parent.inert=false;catalogCount()}
})
async function listPage(id,page=0){
 if(id==='entries'){
  $('#catalogActions').hidden=true
  $('#entries').inert=true
 }
 const token=Symbol()
 versions.set(id,token)
 const params=id==='entries'?catalogParams():
   id==='models'?{q:$('#modelSearch').value}:{publication:$('#publicationView').value,filters:$('#publicationView').value==='pending'?{state:'草稿'}:{state:'已发布并启用'}}
 const el=$('#'+id)
 const result=await paged(id==='models'?'models':'entries',{...params,page})
 if(versions.get(id)!==token)return
 if(id==='entries')directoryObserver?.disconnect()
 const model=id==='models'
 const pendingCard=e=>'<div><label><input type="checkbox" data-version="'+esc(e.version_no)+'" data-review-entry="'+esc(e.id)+'" data-revision="'+esc(e.updated_at)+'"> 选中</label>'+entryCard(e)+'</div>'
 if(model){
  el.classList.toggle('cards',modelView==='card')
  el.dataset.view=modelView
 }
 if(model&&modelView!=='card'&&result.items.length)modelDirectory(el,result.items)
 else if(id==='entries'&&catalogRelation)relationDirectory(el,result,params)
 else materials.cards(el,result.items,model?modelCard:id==='pending'?pendingCard:entryCard,model?'暂无匹配的知识模型':id==='entries'?'暂无匹配条目':'暂无'+$('#publicationTitle').textContent)
 let bar=$('#'+id+'Pager')
 if(!bar){bar=document.createElement('div');bar.className='toolbar';bar.id=id+'Pager';el.after(bar)}
 if(id==='entries'){
  el.inert=false
  bindCatalog(result,params)
 }
 if(id==='pending')bindEntrySelection(result)
 pager(bar,result,p=>listPage(id,p))
}
function modelDirectory(el,models){
 el.replaceChildren()
 if(modelView==='list'){
  el.innerHTML='<table class="atlas-table"><thead><tr><th>知识模型</th><th>业务域</th><th>版本与状态</th><th>要素与引用</th><th>操作</th></tr></thead><tbody>'+models.map(m=>'<tr><td><button data-model="'+esc(m.id)+'">'+esc(m.name)+'</button></td><td>'+esc(m.domain||'未指定')+'</td><td>v'+esc(m.version_no)+' · '+esc(m.state)+'</td><td>'+esc(modelStats(m))+'</td><td>'+draftButton(m)+'</td></tr>').join('')+'</tbody></table>'
  return
 }
 const toolbar=document.createElement('div'),host=document.createElement('div')
 toolbar.className='toolbar'
 const picker=document.createElement('select')
 picker.setAttribute('aria-label','选择画布模型')
 for(const m of models)picker.add(new Option(m.name+' · v'+m.version_no+' · '+m.state,m.id,false,m.id===selectedModel))
 const op=document.createElement('div')
 toolbar.append(picker,op);el.append(toolbar,host)
 const choose=async()=>{
  const m=models[picker.selectedIndex]
  selectedModel=m.id;op.innerHTML=draftButton(m)
  host.textContent='读取模型…'
  const x=await api('/api/knowledge/models/'+encodeURIComponent(m.id)+'/versions/'+m.version_no)
  if(host.isConnected&&selectedModel===m.id)canvas.overview(host,x)
 }
 picker.onchange=()=>choose().catch(e=>notice(e.message,true))
 choose().catch(e=>notice(e.message,true))
}
for(const button of document.querySelectorAll('#kmViews button'))button.onclick=run(async()=>{
 modelView=button.dataset.view
 for(const b of button.parentElement.children)b.setAttribute('aria-pressed',b===button)
 await listPage('models')
})
function pager(el,r,loadPage){
 el.textContent='共 '+r.total+' 项'
 if(r.total<=r.size)return
 el.append(' · 第 '+(r.page+1)+' / '+Math.ceil(r.total/r.size)+' 页 ')
 for(const [name,p] of [['上一页',r.page-1],['下一页',r.page+1]]){
  if(p<0||p*r.size>=r.total)continue
  const btn=document.createElement('button');btn.textContent=name;btn.onclick=run(()=>loadPage(p));el.append(btn)
 }
}
async function load(){
 clearCatalog()
 resetEntries()
 const [c,facets]=await Promise.all([api('/api/knowledge/catalog?compact=1'),paged('facets')])
 Object.assign(state,{systems:c.systems||[],page:c.document_page,sources:c.source_catalog.tables,kinds:c.kinds,columns:c.columns,joinTypes:c.join_types,cardinalities:c.cardinalities,valueTypes:c.value_types,ruleTypes:c.rule_types})
 $('#sap').innerHTML=opt('','选择已接入系统')+c.sources.map(s=>opt(s.id,s.name)).join('')
 for(const [id,[key,title]] of Object.entries(filters)){
  const el=$('#'+id),old=el.value
  el.innerHTML=opt('','全部'+title)+facets[key].map(x=>opt(x,x,x===old)).join('')
 }
 try{await assets()}catch(e){state.assets=[];state.links=[];notice('资产目录暂不可用，'+e.message,true)}
 render()
 if(state.tab==='system')return system.load()
 if(!system.ready)await system.load()
 await listPage(state.tab==='model'?'models':state.tab==='import'?'pending':'entries')
}
async function assets(){
 const [b,first]=await Promise.all([api('/api/knowledge/assets?compact=1'),paged('assets')])
 b.assets=[...new Map([...b.assets,...first.items].map(x=>[pin(x),x])).values()]
 Object.assign(state,b,{assetWindow:first})
 const el=$('#byAsset'),wanted=el.value
 const choices=new Map([...b.assets,...b.links.map(x=>x.ref)].map(a=>[pin(a),a]))
 el.innerHTML=opt('','全部关联资产')+Array.from(choices,([k,a])=>opt(k,assetName(a),k===wanted)).join('')
}
function impact(){
 const links=state.links.filter(e=>!$('#byAsset').value||pin(e.ref)===$('#byAsset').value)
 $('#impact').innerHTML=links.map(e=>`<div class="field">${linkTo({asset_type:'knowledge',asset_id:e.id,name:e.name,version:e.version})} <span>${esc(e.state)} · ${esc(e.ref.concept)} ${esc(state.relations[e.ref.relation]||'使用')} →</span> ${linkTo(e.ref)} ${e.stale?'<b class="validation">版本已变化或停用，需复核</b>':''}</div>`).join('')||'<p class="muted">暂无引用</p>'
}
function render(){
 document.querySelectorAll('main>section').forEach(x=>x.hidden=x.id!==state.tab+'Tab')
 document.querySelectorAll('[data-tab]').forEach(x=>x.setAttribute('aria-selected',x.dataset.tab===state.tab))
 $('#sources').innerHTML=state.sources.map(sourceCard).join('')||'<div class="empty">尚未接入源表元数据</div>'
 impact()
}
function actions(e){
 return `<div id="history"></div><div class="form-actions"><button id="save">${e.id&&e.state!=='草稿'?'另存修订草稿':'保存草稿'}</button>${e.state==='草稿'?'<button id="publish" class="primary">发布已存版本</button>':''}</div>`
}
function show(title,html){
 $('#alert').hidden=true
 $('#dialogTitle').textContent=title
 $('#dialogContent').onchange=$('#dialogContent').onclick=$('#dialogContent').onRename=null
 $('#dialogContent').innerHTML=html
 if(!$('#dialog').open)$('#dialog').showModal()
 $('#dialog').scrollTop=0
}
function edit(kind,e={}){
 const model=kind==='models',base='/api/knowledge/'+kind
 if(model&&(!state.valueTypes||!state.ruleTypes))throw Error('知识模型编辑器需要更新后的开发服务。请重启本项目开发服务后刷新。')
 show(e.name||e.preferred_name||(model?'新建知识模型':'新建知识条目'),model?modelForm(e):entryForm(e))
 if(model){
  bindModel(e)
  const panel=$('#semanticEditor')
  panel.setup('知识模型',e.id,()=>modelBody().definition,e.definition?.semantics,()=>panel.dispatchEvent(new Event('input',{bubbles:true})))
 }
 else{
  const kind=$('#fKind')
  kind.disabled=Boolean(e.id)
  kind.addEventListener('change',()=>{if($('#termHint'))$('#termHint').hidden=kind.value!=='term'})
  kind.closest('.form').insertAdjacentHTML('afterend','<p id="termHint" class="km-note">术语资料发布后，请在知识模型中选择对应概念并发布，才会成为平台正式术语。</p>')
  $('#termHint').hidden=kind.value!=='term'
  kind.onchange=()=>{$('#relationFields').hidden=kind.value!=='relation'}
  kind.onchange()
 }
 const dirty=ev=>{if(ev?.target?.closest('#meaningPanel'))return;if($('#publish')){$('#publish').disabled=true;$('#publish').textContent='请先保存改动'}}
 $('#dialogContent').oninput=dirty
 const saveWithSources=materials.bind(e,model,dirty)
 if(model)canvas.bind(e,()=>saveWithSources(modelBody()))
 $('#save').onclick=run(async()=>{
  if(model)await $('#meaningPanel').lastElementChild.applyPending?.()
  await api(base+(e.id?'/'+e.id:''),{method:e.id?'PUT':'POST',body:JSON.stringify({...saveWithSources(model?modelBody():entryBody()),origin:e.origin,revision:e.updated_at})})
  $('#dialog').close();await load();notice('已保存草稿，核对后可发布。')
 })
 if($('#publish'))$('#publish').onclick=run(async()=>{
  const ai=kind==='entries'&&e.generation==='大模型解析'
  if(ai&&!window.confirm('此条目由大模型解析。已核对内容和原文依据，确认发布？'))return
  await post(kind+'/'+e.id+'/publish',{revision:e.updated_at,human_confirmed:ai})
  $('#dialog').close();await load();notice(e.kind==='term'?'已发布术语资料。请在知识模型中关联概念并发布。':'已发布并启用。')
 })
 if(e.id){
  const box=$('#history')
  api(base+'/'+e.id+'/versions').then(x=>box.innerHTML='<p>版本与依据</p>'+x.versions.map(v=>`<button data-hist="${kind}/${e.id}/versions/${v.version_no}">v${v.version_no} · ${esc(v.state)}</button>`).join('')).catch(err=>box.textContent=err.message)
 }
}
let refs=[],maps=[],terms=[]
function modelForm(m){
 const d=m.definition||{}
 refs=structuredClone(d.references||[])
 maps=structuredClone(d.mappings||[])
 terms=state.assets.filter(a=>a.kind==='term')
 return `<div class="form"><label>模型名称<input id="mName" value="${esc(m.name)}"></label><label>业务域<input id="mDomain" value="${esc(m.domain)}"></label></div>
 <div id="modelOwners" class="toolbar"><strong>归属系统</strong>${state.ownerChoices(d.systems)}</div>
 <model-semantics id="semanticEditor"></model-semantics>
 <details id="meaningPanel"><summary>模型画布 · 选择节点定位编辑</summary><div></div></details>
 <h3>概念与粒度</h3><div id="concepts"></div><button id="addConcept">＋ 概念</button>
 <h3>关系</h3><div id="relations"></div><button id="addRelation">＋ 关系</button>
 <h3>属性</h3><div id="props"></div><button id="addProp">＋ 属性</button>
 <h3>约束</h3><div id="limits"></div><button id="addRule">＋ 约束</button>
 <div class="form"><label>模型依据<input id="evidence" value="${esc(d.evidence)}" placeholder="可引用下方已发布资产或填写来源"></label><label>修订说明<input id="change" value="${esc(m.state==='草稿'?d.change_note:'')}" placeholder="修订时请说明变更"></label></div>
 <h3>来源映射</h3><div id="mapped"></div><div class="toolbar"><select id="mapConcept"></select><select id="sourceField"></select><button id="addMap">添加映射</button></div>
 <h3>引用已发布资产</h3><div id="chosen"></div><div class="toolbar"><select id="refConcept"></select><select id="relation">${Object.entries(state.relations).map(([k,v])=>opt(k,v)).join('')}</select><select id="asset"></select><button id="addRef">添加引用</button></div>${actions(m)}`
}
const displayLine=x=>typeof x==='string'?x:[x.concept,x.property,x.name,x.type,x.unit,x.required?'必填':'',x.multiple?'多值':'',x.kind,x.min,x.max].filter(Boolean).join(' · ')
function addProperty(p={}){
 if(typeof p==='string')p={name:p}
 insert('#props',`<select class="owner" data-init="${esc(p.concept)}"></select><input placeholder="属性名称" value="${esc(p.name)}"><select>${state.valueTypes.map(x=>opt(x,x,x===p.type)).join('')}</select><input placeholder="单位或币种" value="${esc(p.unit)}"><label><input type="checkbox" ${p.required?'checked':''}>必填</label><label><input type="checkbox" ${p.multiple?'checked':''}>多值</label>`)
 $('#props').lastChild.original=p
 updateNames()
}
function properties(){
 return Array.from($('#props').children,r=>{
  const [c,n,t,u,a,b]=r.children
  return {...r.original,concept:c.value,name:n.value.trim(),type:t.value,unit:u.value.trim(),required:a.firstChild.checked,multiple:b.firstChild.checked}
 })
}
function updateRules(){
 if(populating)return
 for(const el of document.querySelectorAll('#limits .attr')){
  const old=el.value||el.dataset.init
  el.innerHTML=opt('','选择属性')+properties().filter(x=>x.name).map(x=>{const key=JSON.stringify([x.concept,x.name]);return opt(key,[x.concept,x.name].filter(Boolean).join(' · '),old===key)}).join('')
  delete el.dataset.init
 }
}
function addRule(r={}){
 if(typeof r==='string')r={name:r}
 insert('#limits',`<select>${state.ruleTypes.map(x=>opt(x,x,x===r.kind)).join('')}</select><select class="attr" data-init="${esc(JSON.stringify([r.concept||'',r.property]))}"></select><input placeholder="约束说明" value="${esc(r.name)}"><input placeholder="下限" value="${esc(r.min)}"><input placeholder="上限" value="${esc(r.max)}">`)
 const row=$('#limits').lastChild
 row.original=r
 const [type,, ,lo,hi]=row.children
 type.onchange=()=>{lo.hidden=type.value!=='范围';hi.hidden=!['范围','多值上限'].includes(type.value)}
 type.onchange()
 updateRules()
}
function constraints(){
 return Array.from($('#limits').children,r=>{
  const [k,p,n,lo,hi]=r.children,[concept,property]=JSON.parse(p.value||'["",""]')
  return {...r.original,kind:k.value,name:n.value.trim(),concept,property,min:lo.hidden?'':lo.value,max:hi.hidden?'':hi.value}
 })
}
const names=()=>Array.from(document.querySelectorAll('#concepts .cName'),x=>x.value.trim()).filter(Boolean)
let populating=false
function updateNames(){
 if(populating)return
 const candidates=names()
 for(const el of document.querySelectorAll('#relations .end,#mapConcept,#refConcept,#props .owner')){
  const s=el.value||el.dataset.init
  el.innerHTML=opt('',el.id==='refConcept'||el.classList.contains('owner')?'整个模型':'选择概念')+candidates.map(n=>opt(n,n,n===s)).join('')
  delete el.dataset.init
 }
 updateRules()
}
function insert(id,html){
 const row=document.createElement('div')
 row.className='toolbar'
 row.innerHTML=html+'<button>移除</button>'
 row.querySelector('button').onclick=()=>{row.remove();updateNames();$('#dialogContent').oninput()}
 $(id).append(row)
}
function addConcept(c={}){
 const old=c.term_id&&!terms.some(t=>t.asset_id===c.term_id&&t.version===String(c.term_version))
 insert('#concepts',`<input class="cName" value="${esc(c.name)}" placeholder="概念名称"><input value="${esc(c.granularity)}" placeholder="业务粒度"><select>${opt('','选择术语（可选）')+terms.map((t,i)=>opt(i,assetName(t),t.asset_id===c.term_id&&t.version===String(c.term_version))).join('')+(old?opt('stale','原术语已变化，请重新选择',true):'')}</select>`)
 const row=$('#concepts').lastChild
 row.original=c
 let oldName=c.name
 row.querySelector('input').onchange=()=>{
  const next=row.firstChild.value.trim()
  if(oldName&&next&&oldName!==next){
   for(const el of document.querySelectorAll('#relations .end,#mapConcept,#refConcept,#props .owner')){
    if(el.value===oldName){el.value='';el.dataset.init=next}
   }
   for(const el of document.querySelectorAll('#limits .attr')){
    if(!el.value)continue
    const key=JSON.parse(el.value)
    if(key[0]===oldName){key[0]=next;el.value='';el.dataset.init=JSON.stringify(key)}
   }
   for(const x of [...refs,...maps])if(x.concept===oldName)x.concept=next
   $('#dialogContent').onRename?.()
   $('#dialogContent').querySelector('.docpanel')?.dispatchEvent(new CustomEvent('renameConcept',{detail:[oldName,next]}))
   oldName=next
  }else if(next)oldName=next
  updateNames()
 }
 row.querySelector('select').onchange=ev=>{const t=terms[ev.target.value];if(t&&!row.firstChild.value)row.firstChild.value=t.name;updateNames()}
 updateNames()
}
function addRelation(r={}){
 insert('#relations',`<select class="end" data-init="${esc(r.subject)}"></select><input placeholder="关系名称" value="${esc(r.predicate)}"><select class="end" data-init="${esc(r.object)}"></select><select>${opt('','基数')+state.cardinalities.map(c=>opt(c,c,c===r.cardinality)).join('')}</select>`)
 $('#relations').lastChild.original=r
 updateNames()
}
function bindModel(m){
 const d=m.definition||{}
 populating=true
 try{
 ;(d.concepts?.length?d.concepts:[{}]).forEach(addConcept)
 ;(d.relations||[]).forEach(addRelation)
 ;(d.properties||[]).forEach(addProperty)
 ;(d.constraints||[]).forEach(addRule)
 }finally{populating=false}
 updateNames()
 $('#props').onchange=updateRules
 $('#props').addEventListener('change',ev=>{
  const row=ev.target.parentElement
  if(row.parentElement!==$('#props')||ev.target!==row.children[1])return
  const old=row.children[1].defaultValue,next=row.children[1].value.trim(),concept=row.children[0].value
  if(!old||!next||old===next)return
  for(const ref of refs)if(ref.concept===concept&&ref.guard_property===old)ref.guard_property=next
  draw()
  for(const el of document.querySelectorAll('#limits .attr')){
   if(el.value===JSON.stringify([concept,old])){el.dataset.init=JSON.stringify([concept,next]);el.value=''}
  }
  $('#dialogContent').querySelector('.docpanel')?.dispatchEvent(new CustomEvent('renameAttribute',{detail:[concept,old,next]}))
  row.children[1].defaultValue=next
 },true)
 $('#addProp').onclick=()=>{addProperty();touch()}
 $('#addRule').onclick=()=>{addRule();touch()}
 const touch=()=>$('#dialogContent').oninput()
 $('#addConcept').onclick=()=>{addConcept();touch()}
 $('#addRelation').onclick=()=>{addRelation();touch()}
 const options=state.assets.filter(a=>a.asset_id!==m.id)
 $('#asset').innerHTML=opt('','选择有效版本')+options.map((a,i)=>opt(i,assetName(a))).join('')
 const guard=document.createElement('select')
 guard.setAttribute('aria-label','指标结果约束属性')
 $('#addRef').before(guard)
 function guardOptions(){
  const a=options[$('#asset').value],concept=$('#refConcept').value
  guard.hidden=a?.asset_type!=='metric'||$('#relation').value!=='constrainedBy'
  const old=guard.value
  guard.innerHTML=opt('','仅引用，不校验结果')+properties().filter(x=>concept&&x.concept===concept&&x.unit&&x.name&&!x.multiple&&['整数','小数','金额','数量'].includes(x.type)).map(x=>opt(x.name,'按 '+x.name+' 校验指标（'+x.unit+'）',x.name===old)).join('')
 }
 for(const el of [$('#relation'),$('#asset'),$('#refConcept'),$('#props'),$('#concepts')])el.addEventListener('change',guardOptions)
 guardOptions()
 const picker=document.createElement('div')
 picker.className='toolbar'
 picker.innerHTML='<input type="search" placeholder="按名称或技术名查找其他已发布知识"><button>查找知识条目</button><span></span>'
 $('#concepts').before(picker)
 const controls=picker.children
 let series=0
 async function more(page=0){
  const id=++series
  const result=await paged('assets',{q:controls[0].value,page})
  if(id!==series||!picker.isConnected)return
  for(const a of result.items){
   if(!options.some(x=>pin(x)===pin(a))){
    $('#asset').append(new Option(assetName(a),options.length));options.push(a)
   }
   if(a.kind==='term'&&!terms.some(x=>pin(x)===pin(a)))terms.push(a)
  }
  for(const select of $('#concepts').querySelectorAll('select')){
   const val=select.value,stale=select.querySelector('[value=stale]')
   select.innerHTML=opt('','选择术语（可选）')+terms.map((t,i)=>opt(i,assetName(t))).join('')
   if(stale)select.append(stale)
   select.value=val
  }
  pager(controls[2],result,more)
  controls[2].append(' · 本页条目已加入下拉选项')
 }
 controls[1].onclick=run(()=>more())
 const fields=state.sources.filter(t=>t.enabled).flatMap(t=>t.fields.map(f=>({system:t.source_name,table:t.table_name,field:f.technical_name,table_id:t.id,version:t.version,label:f.label})))
 $('#sourceField').innerHTML=opt('','选择已启用的源字段')+fields.map((f,i)=>opt(i,[f.system,f.table,f.field,f.label].join(' · '))).join('')
 function draw(){
  for(const [id,arr] of [['#chosen',refs],['#mapped',maps]]){
   $(id).innerHTML=arr.map((x,i)=>`<div class="field"><span>${esc((x.concept||'整个模型')+(x.guard_property?' · 校验 '+x.guard_property:''))} · ${id==='#chosen'?esc(state.relations[x.relation]||'使用')+' '+linkTo(x):esc([x.system,x.table,x.field,x.label].join(' · '))}</span><button data-i="${i}">移除</button></div>`).join('')
   $(id).querySelectorAll('button[data-i]').forEach(el=>el.onclick=()=>{arr.splice(+el.dataset.i,1);draw();touch()})
  }
 }
 $('#dialogContent').onRename=draw
 draw()
 $('#addMap').onclick=()=>{const f=fields[$('#sourceField').value],concept=$('#mapConcept').value;if(!f||!concept)return notice('请选择概念和源字段。',true);maps.push({...f,concept});draw();touch()}
 $('#addRef').onclick=()=>{const a=options[$('#asset').value],concept=$('#refConcept').value,relation=$('#relation').value
 if(!a||refs.some(x=>pin(x)===pin(a)&&x.concept===concept&&x.relation===relation))return notice('请选择未添加的有效资产。',true)
 refs.push({...a,relation,concept,...(!guard.hidden&&guard.value?{guard_property:guard.value}:{})});guard.value='';draw();touch()}
}
function modelBody(){
 const concepts=Array.from($('#concepts').children,r=>{
  const [n,g,t]=r.children,a=terms[t.value]
  if(t.value==='stale')throw Error('请核对已变化的术语版本。')
  return {node_id:r.original.node_id,term_node_id:r.original.term_node_id,name:n.value.trim(),granularity:g.value.trim(),term_id:a?.asset_id,term_version:a?.version,term_name:a?.name}
 }).filter(c=>c.name||c.granularity||c.term_id||c.node_id)
 const relations=Array.from($('#relations').children,r=>{const [s,p,o,c]=r.children;return {node_id:r.original.node_id,subject:s.value,predicate:p.value.trim(),object:o.value,cardinality:c.value}})
 return {name:$('#mName').value,domain:$('#mDomain').value,definition:{semantics:$("#semanticEditor")?.spec||{},systems:state.selectedOwners($("#modelOwners")),concepts,relations,references:refs,mappings:maps,properties:properties(),constraints:constraints(),evidence:$('#evidence').value,change_note:$('#change').value}}
}


function structure(d){
 const card=n=>`<strong class="node">${esc(n)}</strong>`
 return `<model-semantics id="semanticHistory"></model-semantics><h3>知识结构</h3>${d.concepts.map(c=>`<div class="row">${card(c.name)} ${esc(c.granularity)} ${c.term_id?linkTo({asset_type:'entry',asset_id:c.term_id,name:'术语',version:c.term_version}):''}</div>`).join('')}
 ${d.relations.map(r=>`<div class="row">${card(r.subject)} → ${esc(r.predicate)} · ${esc(r.cardinality)} → ${card(r.object)}</div>`).join('')}
 <p>属性 · ${esc(d.properties.map(displayLine).join('、')||'未定义')}</p><p>约束 · ${esc(d.constraints.map(displayLine).join('、')||'未定义')}</p>
 ${d.mappings.map(m=>`<p>${esc(m.concept)} ← ${esc([m.system,m.table,m.field,m.label].join(' · '))} · v${esc(m.version)}</p>`).join('')}
 ${d.references.map(a=>`<p>${esc((a.concept||'整个模型')+(a.guard_property?' · 校验 '+a.guard_property:''))} · ${esc(state.relations[a.relation]||'使用')} ${linkTo(a)}</p>`).join('')}`
}
async function historyView(path){
 const x=await api('/api/knowledge/'+path)
 const model=path.startsWith('models/')
 const info=model?(x.published_at?graphLink(x)+structure(x.definition):'<p>草稿尚未生成发布结构。</p>'):`<p>${esc(x.definition)}</p><p>${esc(relationText(x.relation_spec))}</p><p>${esc(x.evidence.map(e=>e.text).join(' · '))}</p>`
 show((x.name||x.preferred_name)+' · v'+x.version_no,`<p>${esc(x.state)} · ${esc(x.published_at||x.updated_at)}</p>${info}${materials.history(x,model)}<details><summary>版本内容和依据</summary><pre>${esc(JSON.stringify(x,null,2))}</pre></details>`)
 if(model&&$('#semanticHistory'))$('#semanticHistory').setup('知识模型',x.id,()=>x.definition,x.definition.semantics)
}
document.addEventListener('click',async e=>{
 if(e.target.closest('a'))return
 const draft=e.target.closest('[data-open-draft]')
 if(draft){
  try{
   await assets()
   const model=await api('/api/knowledge/models/'+encodeURIComponent(draft.dataset.openDraft))
   if(model.state!=='草稿')throw Error('版本已变化，请刷新目录。')
   selectedModel=model.id
   edit('models',model)
   $('#meaningPanel').open=true
   $('#meaningPanel').scrollIntoView({block:'start'})
  }catch(err){notice(err.message,true)}
  return
 }
const viewEntry=e.target.closest('[data-entry-view]'); if(viewEntry){const x=await api('/api/knowledge/entries/'+encodeURIComponent(viewEntry.dataset.entry)); const ev=(x.evidence||[]).map(v=>`<li><strong>${esc(v.type||(v.source?'原文资料':'人工说明'))}</strong> · ${esc(v.source?.name||v.file||'未指定资料')} · ${esc(v.location||v.source?.n||'未指定位置')}<br><span class="muted">${esc(v.text||'')}</span></li>`).join('')||'<li>暂无依据</li>'; show((x.preferred_name||'内容条目')+' · v'+x.version_no,`<div class="asset-detail"><p><b>状态：</b>${esc(x.state)}　<b>适用系统：</b>${esc(x.system_name||'未限定')}</p><h3>知识定义</h3><p>${esc(x.definition||'暂无定义')}</p><h3>来源依据</h3><ul>${ev}</ul><h3>版本与追踪</h3><p>版本 v${esc(x.version_no)} · ${esc(x.updated_at||x.published_at||'')}</p></div>`); return} const el=e.target.closest('[data-model],[data-entry],[data-source-entry],[data-hist]')
 if(!el)return
 try{
  const {model,entry,sourceEntry,hist}=el.dataset
  if(hist){
   if(el.closest('#chosen')){window.open('/知识库.html?history='+encodeURIComponent(hist),'_blank','noopener');return}
   return await historyView(hist)
  }
  if(entry&&el.closest('#pending')&&$('#publicationView').value==='published')return historyView('entries/'+entry+'/versions/'+el.parentElement.querySelector('input').dataset.version)
  if(entry)return edit('entries',await api('/api/knowledge/entries/'+entry))
  if(model){await assets();return edit('models',await api('/api/knowledge/models/'+model))}
  const t=state.sources.find(x=>x.id===sourceEntry)
  edit('entries',{kind:t.kind==='SAP'?'sap_table':'term',preferred_name:t.table_name,technical_name:t.table_name,system_name:t.source_name,evidence:[{text:[t.source_name,t.table_name,'映射 v'+t.version].join(' · ')}]})
 }catch(ex){notice(ex.message,true)}
})
let upload
const importStatus=(text,error=false)=>{
 const n=$('#importStatus')
 n.textContent=text
 n.hidden=!text
 n.className='notice'+(error?' error':'')
}
function clearBatch(){
 upload=null
 $('#batch').replaceChildren()
 $('#commit').disabled=true
 importStatus('')
}
async function removeEntries(items,source,after){
 if(!items.length)throw Error('请选择内容条目。')
 const dialog=document.createElement('dialog')
 dialog.style.cssText='width:min(560px,90vw);border:1px solid #d4e0f5;border-radius:16px;color:inherit'
 dialog.innerHTML='<h3>删除内容条目</h3><p role="status">正在检查引用…</p><div style="max-height:42vh;overflow:auto"></div><button>取消</button> <button hidden></button>'
 document.body.append(dialog)
 const [cancel,submit]=dialog.querySelectorAll('button'),status=dialog.querySelector('p')
 cancel.onclick=()=>dialog.close()
 dialog.onclose=()=>dialog.remove()
 dialog.showModal()
 const send=extra=>post('documents/remove-entries',{items,source,...extra})
 try{
  const preview=await send({})
  const count=preview.items.filter(x=>!x.reason).length
  for(const x of preview.items){
   const line=document.createElement('p')
   line.textContent=x.name+' · v'+x.version+' · '+x.state+' · '+(x.reason?'保留，'+x.reason:'将删除')
   dialog.querySelector('div').append(line)
  }
  status.textContent='可删除 '+count+' 条，保留 '+(preview.items.length-count)+' 条。删除包括全部版本，不能在页面恢复。原资料保留。'
  if(!count)return
  submit.hidden=false
  submit.textContent='确认删除 '+count+' 条'
  submit.onclick=async()=>{
   submit.disabled=cancel.disabled=true
   dialog.oncancel=e=>e.preventDefault()
   try{
    const result=await send({confirmed:true,token:preview.token})
    dialog.close()
    $('#entryStatus').textContent='已删除 '+result.count+' 条内容条目。'
    if(after)after(result.count)
    await load()
   }catch(e){
    cancel.disabled=false
    dialog.oncancel=null
    status.textContent=e.message
    notice(e.message,true)
   }
  }
 }catch(e){status.textContent=e.message}
}
const entrySelection=new Map()
const entryBoxes=()=>[...document.querySelectorAll('#pending input[data-review-entry]')]
const entryItem=e=>({id:e.id,version:e.version_no,revision:e.updated_at,name:e.preferred_name,generation:e.generation})
function selectionCount(){
 $('#entryCount').textContent='已选 '+entrySelection.size+' 条'
 $('#clearEntries').hidden=!entrySelection.size
}
function resetEntries(){
 entrySelection.clear()
 entryBoxes().forEach(x=>x.checked=false)
 selectionCount()
}
function bindEntrySelection(result){
 const items=new Map(result.items.map(e=>[e.id,entryItem(e)]))
 for(const x of entryBoxes()){
  const item=items.get(x.dataset.reviewEntry),old=entrySelection.get(item.id)
  if(old&&(old.version!==item.version||old.revision!==item.revision))entrySelection.delete(item.id)
  x.checked=entrySelection.has(item.id)
  x.onchange=()=>{
   if(x.checked)entrySelection.set(item.id,item)
   else entrySelection.delete(item.id)
   selectionCount()
  }
 }
 $('#everyPublished').hidden=$('#publicationView').value!=='published'||!result.total
 $('#everyPublished').textContent='跨页全选（'+result.total+' 条）'
 selectionCount()
}
$('#clearEntries').onclick=resetEntries
$('#everyPublished').onclick=run(async()=>{
 const panel=$('#pending').parentElement
 panel.inert=true
 try{
  const all=new Map()
  let total
  for(let page=0;;page++){
   const r=await paged('entries',{publication:'published',page})
   total??=r.total
   if(r.page!==page||r.total!==total)throw Error('列表已变化，请刷新后重选。')
   for(const e of r.items)all.set(e.id,entryItem(e))
   if((page+1)*r.size>=total)break
  }
  if(all.size!==total||entryBoxes().some(x=>all.get(x.dataset.reviewEntry)?.revision!==x.dataset.revision))throw Error('条目已变化，请刷新后重选。')
  resetEntries()
  for(const [id,item] of all)entrySelection.set(id,item)
  entryBoxes().forEach(x=>x.checked=true)
  selectionCount()
 }finally{panel.inert=false}
})
$('#deleteEntries').onclick=run(()=>removeEntries([...entrySelection.values()],undefined,resetEntries))
$('#allEntries').onclick=()=>{
 const boxes=entryBoxes(),next=boxes.some(x=>!x.checked)
 boxes.forEach(x=>{x.checked=next;x.onchange()})
}
async function showEntries(view){
 resetEntries()
 $('#entryStatus').textContent=''
 const active=view==='published'
 $('#publicationView').value=view
 $('#publicationTitle').textContent=active?'已发布内容条目':'待发布内容条目'
 $('#acceptEntries').hidden=active
 $('#unpublishEntries').hidden=!active
 $('#pending').replaceChildren()
 await listPage('pending')
}
$('#publicationView').onchange=run(()=>showEntries($('#publicationView').value))
for(const [id,action] of [['acceptEntries','publish'],['unpublishEntries','unpublish']]){
 $('#'+id).onclick=run(async()=>{
  const rows=[...entrySelection.values()]
  const output=$('#entryStatus')
  if(!rows.length)throw Error('请选择内容条目。')
  const ai=rows.filter(x=>x.generation==='大模型解析')
  if(action==='publish'&&ai.length&&!window.confirm('含 '+ai.length+' 条大模型解析结果。已逐条核对内容和依据，确认发布？'+String.fromCharCode(10)+ai.map(x=>x.name).join('、')))return
  if(action==='unpublish'&&!window.confirm('确认取消发布所选 '+rows.length+' 条内容条目？已被模型引用的条目将保留。原资料不会删除。'))return
  const failures=[]
  $('#pending').parentElement.inert=true
  try{
   for(const [i,x] of rows.entries()){
    output.textContent='正在处理 '+(i+1)+' / '+rows.length+' · '+x.name
    if(!x.revision){failures.push(x.name+' · 版本缺失，请刷新');continue}
    try{await post('entries/'+x.id+'/'+action,{revision:x.revision,version:x.version,human_confirmed:action==='publish'&&x.generation==='大模型解析'})}
    catch(e){failures.push(x.name+' · '+e.message)}
   }
   resetEntries()
   output.textContent='成功 '+(rows.length-failures.length)+' 项，失败 '+failures.length+' 项。'+failures.join(' / ')
   await load()
  }finally{$('#pending').parentElement.inert=false}
 })
}
$('#template').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\ufeff'+state.columns.join(',')+'\r\n'],{type:'text/csv;charset=utf-8'}))
 a.download='知识目录模板.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href))
}
async function reviewDocument(material){
 clearBatch()
 $('#organize').hidden=false
 const b=await post('import',{document:material})
 upload={document:material,batch:b.batch}
 review(b)
 if(!b.rows.length){
  importStatus('没有识别到目录结构，请在原文片段旁点击「整理为条目」。')
  $('#organize').scrollIntoView({block:'center'})
  return
 }
 importStatus(b.sheet+' · 已留存原件 · 可整理 '+b.rows.filter(x=>x.ready).length+' 项，保存后可发布。')
 $('#commit').scrollIntoView({block:'center'})
}
$('#selectReady').onclick=()=>{
 const checks=[...document.querySelectorAll('#batch input:not(:disabled)')]
 const next=checks.some(x=>!x.checked)
 checks.forEach(x=>x.checked=next)
}
function review(b){
 $('#batch').innerHTML=b.rows.map(r=>`<label class="review"><input type="checkbox" value="${r.line}" ${r.ready?'':'disabled'}><b>${esc(r.location||("第 "+r.line+" 行"))}　${esc(r.name)} ${esc(r.technical)}</b> <span>${esc(r.definition)} ${esc(relationText(r.relation_spec))} · ${esc(r.evidence)} ${r.previous?'原定义 '+esc(r.previous):''}</span><span>${esc(r.status)}</span></label>`).join('')
 $('#commit').disabled=!b.rows.some(x=>x.ready)
}
$('#commit').onclick=run(async()=>{
 const selected=Array.from(document.querySelectorAll('#batch input:checked'),x=>Number(x.value))
 if(!upload||!selected.length)throw Error('请先勾选预检通过的行。')
 const result=await post('import',{...upload,selected})
 review(result)
 const saved=result.rows.filter(r=>r.id&&selected.includes(r.line)).length
 importStatus('已生成 '+saved+' 条待发布内容，选中但未保存 '+(selected.length-saved)+' 行。请在下方核对。')
 await load()
})
$('#lookup').onclick=run(async()=>{
 $('#matches').replaceChildren()
 const b=await post('search',{q:$('#question').value,system_name:$('#system').value,product_version:$('#product').value,as_of:$('#asOf').value})
 $('#matches').innerHTML=`<p>${esc(b.status)} · ${b.count} 条 · 追踪号 ${esc(b.trace)}</p>`+b.entries.map(e=>`<div class="field">${linkTo({asset_type:'entry',asset_id:e.id,version:e.version_no,name:e.preferred_name})}<span>${esc(e.reason)} · ${esc(e.technical_name)} · ${esc(e.system_name)} · ${esc(e.definition)} ${esc(relationText(e.relation_spec))} · ${esc(e.evidence.map(x=>x.text).join('、'))}</span></div>`).join('')+b.omitted.map(x=>`<p>未采用 · ${esc(x.name+' · '+x.reason)}</p>`).join('')
})
$('#modelLookup').onclick=run(async()=>{
 $('#matches').replaceChildren()
 const b=await post('model-evidence',{q:$('#question').value})
 $('#matches').innerHTML='<p>已发布模型依据 · '+b.items.length+' 项 · 不限定系统或日期 · 追踪号 '+esc(b.trace)+'</p>'+
 b.items.map(e=>'<div class="field">'+linkTo({asset_type:'knowledge',asset_id:e.id,version:e.version,name:e.name})+
 '<span>'+esc(e.target.filter(Boolean).join(' · ')+' → '+(e.ai?'AI 提取 '+e.ai.claim+' · 原文 ':'')+e.value+' ｜ '+e.file+' v'+e.source_version+' · '+e.location)+
 (e.review?' <strong class="docwarn">资料已更新，需复核</strong>':'')+'</span></div>').join('')
})
$('#verify').onclick=run(async()=>{
 $('#dictionary').textContent='正在读取 SAP 字段目录…'
 try{
  const b=await post('verify',{source:$('#sap').value,name:$('#technical').value.trim().toUpperCase(),confirmed:true})
  $('#dictionary').innerHTML=`<p>${esc(b.name)} · 主键 ${esc(b.keys.join(' + ')||'未知')} · ${esc(b.trace)}</p>`+Object.entries(b.fields).map(([k,v])=>`<div class="field">${esc(k)} · ${esc(v)} · ${esc(b.types[k])}</div>`).join('')
 }catch(e){$('#dictionary').textContent=e.message}
})
document.querySelectorAll('[data-tab]').forEach(x=>x.onclick=run(async()=>{state.tab=x.dataset.tab
 const importing=state.tab==='import'
 if(importing)$('#importTab').inert=true
 render()
 try{await load();if(importing)await materials.library()}
 finally{if(importing)$('#importTab').inert=false}}))
for(const id of ['search','kind','modelSearch',...Object.keys(filters)])$('#'+id).oninput=()=>{if(id!=='modelSearch'){clearCatalog();$('#catalogStatus').textContent=''}return listPage(id==='modelSearch'?'models':'entries').catch(e=>notice(e.message,true))}
$('#catalogRelationView').onclick=run(async()=>{clearCatalog();catalogRelation=!catalogRelation;$('#entries').dataset.view=catalogRelation?'relation':'card';$('#catalogRelationView').textContent=catalogRelation?'卡片列表':'关系视图';await listPage('entries')})
$('#byAsset').onchange=impact
$('#closeDialog').onclick=()=>$('#dialog').close()
$('#newEntry').onclick=()=>edit('entries')
$('#createFromDoc').onclick=run(()=>window.createFromKnowledge({api,post,run,notice,show,edit,assets,esc,opt}))
$('#newModel').onclick=run(async()=>{await assets();edit('models')})
async function start(){
 await load()
 const q=new URLSearchParams(location.search)
 if(q.get('tab')==='model'){
  state.tab='model';modelView=['card','list','canvas'].includes(q.get('view'))?q.get('view'):'card';selectedModel=q.get('model')||'';render();await listPage('models')
 }
 if(q.has('file'))await system.focusFile(q.get('file'))
 if(q.has('topic'))await system.selectGroup(q.get('topic'))
 if(q.has('model')){
  const id=q.get('model'),v=q.get('rev')
  if(!/^[a-z0-9_]+$/.test(id)||!/^\d+$/.test(v))throw Error('请核对模型版本。')
  const m=await api('/api/knowledge/models/'+id+'/versions/'+v)
  if(!m.published_at)throw Error('仅可打开已发布版本。')
  await canvas.show(m,q.get('node'))
 }
 if(/^(entries|models)\/[a-z0-9_]+\/versions\/\d+$/.test(q.get('history')||''))await historyView(q.get('history'))
 if(q.has('type')){
  state.tab='model';render();await listPage('models')
  const option=[...$('#byAsset').options].find(x=>{if(!x.value)return false;const [t,id,v]=JSON.parse(x.value);return t===q.get('type')&&id===q.get('asset')&&(!q.has('v')||v===q.get('v'))})
  if(option){$('#byAsset').value=option.value;impact();$('#byAsset').scrollIntoView()}
  else $('#impact').textContent='此版本未发布或暂无引用。'
 }
}
start().catch(e=>notice(e.message,true))
})()

