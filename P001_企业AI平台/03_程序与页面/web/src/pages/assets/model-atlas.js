// Render the same native fields, local explanations and versioned links as the editor.
window.modelAtlas=function(host,{m,read,editable,initial,post,esc,run,linkTo,structure,evidence}){
 const $=s=>document.querySelector(s)
 const make=(parent,tag,cls,text)=>{
  const el=document.createElement(tag)
  if(cls)el.className=cls
  if(text!=null)el.textContent=text
  parent.append(el);return el
 }
 const button=(parent,label,fn,cls)=>{
  const b=make(parent,'button',cls,label);b.type='button';b.onclick=run(fn);return b
 }
 const jump=el=>{el?.scrollIntoView({block:'center'});el?.querySelector('input,select')?.focus({preventScroll:true})}
 const colors=['#3173d9','#098978','#7653bf','#3183a8','#c07a26','#8661b8','#72869e']
 const fields=['术语','概念','映射','关系','约束规则']
 const bar=make(host,'div','ma-tools')
 const toggle=on=>{
  tree.hidden=!on;network.hidden=on;query.hidden=!on
  overview.setAttribute('aria-pressed',on);graph.setAttribute('aria-pressed',!on)
  if(!on){if(!redraw)redraw=structure(network);else redraw()}
 }
 let redraw,seq=0,selected=initial,groups,definition
 const overview=button(bar,'五类语义',()=>toggle(true))
 const graph=button(bar,'概念关系图',()=>toggle(false))
 const query=make(bar,'input');query.type='search';query.placeholder='搜索要素、来源或引用模型'
 button(bar,'刷新',()=>refresh())
 if(editable)button(bar,'保存草稿',()=>$('#save').click(),'primary')
 const tree=make(host,'div','ma-stage'),network=make(host,'div','ma-stage')
 const board=make(tree,'div','ma-board'),info=make(tree,'div','ma-info')
 const note=make(host,'small','muted')
 toggle(true)
 function collect(d,r){
  groups=new Map([...fields,'跨模型与资产引用','属性'].map(k=>[k,[]]))
  function add(group,label,id,extra={}){
   const node={group,label,id,...extra}
   groups.get(group).push(node);return node
  }
  const index=new Map()
  const native=(group,x,i,label,selector,key=x.node_id)=>{
   if(!label)return
   const p=add(group,label,key||selector+i,{x,i,selector})
   if(key)index.set(key,p)
  }
  d.concepts.forEach((x,i)=>{
   native('概念',x,i,x.name,'#concepts')
   if(x.term_id)native('术语',x,i,(x.term_name||x.name)+' → '+x.name,'#concepts',x.term_node_id)
  })
  d.relations.forEach((x,i)=>native('关系',x,i,[x.subject,x.predicate,x.object].filter(Boolean).join(' → ')+(x.cardinality?' · '+x.cardinality:''),'#relations'))
  d.properties.forEach((x,i)=>native('属性',x,i,[x.concept,x.name,x.type,x.unit].filter(Boolean).join(' · '),'#props'))
  d.constraints.forEach((x,i)=>native('约束规则',x,i,[x.concept,x.property,x.name,x.kind,x.min,x.max].filter(t=>t!==undefined&&t!=='').join(' · '),'#limits'))
  d.mappings.forEach((x,i)=>native('映射',x,i,x.concept+' → '+[x.system,x.table,x.field].join('.')+' · v'+x.version,'#mapped'))
  d.references.forEach((x,i)=>add('跨模型与资产引用',(x.concept||'本模型')+' → '+x.name+' · v'+x.version,x.node_id||'asset'+i,{asset:x,x,i,selector:'#chosen'}))
  for(const k of fields){
   const part=d.semantics?.[k]||{}
   for(const [i,label] of (part.local||[]).entries()){
    const src=(d.sources||[]).find(s=>s.target?.[1]===k&&s.target[2]===label)
    add(k,label,src?.node_id||k+'-local-'+i,{local:true,i})
   }
   for(const [i,l] of (part.links||[]).entries()){
    const ref=l.ref
    const hit=r.choices.find(x=>x.group===k&&['kind','id','version','key'].every(f=>x.ref[f]===ref[f]))
    const bind=index.get(l.bind)||r.groups[k]?.items.find(x=>x.key===l.bind)
    const model=(hit?.model||ref.id)+' v'+ref.version
    const label=(bind?bind.label+' ← ':'')+(hit?.label||'定义不可用')+' · '+model
    const p=add(k,label,'link-'+k+i,{link:l,ref,warning:!hit?.active||!!l.bind&&!bind,model,i})
    groups.get('跨模型与资产引用').push(p)
   }
  }
  for(const [i,u] of (r.incoming||[]).entries()){
   if(String(u.locked)!==String(m.version_no))continue
   add('跨模型与资产引用',u.model+' v'+u.version+(u.concept?' · '+u.concept:'')+' → 本模型 v'+u.locked,'incomingK'+i,{ref:u,knowledge:true,incoming:true})
  }
  for(const [i,u] of r.users.entries()){
   if(String(u.locked)!==String(m.version_no))continue
   const owner=index.get(u.key)
   add('跨模型与资产引用',u.model+' v'+u.version+' → 本模型 v'+u.locked+' · '+u.group+(owner?' · '+owner.label:''),'incoming'+i,{ref:u,incoming:true})
  }
 }
 async function focusSection(k){
  const el=$('#semanticEditor')
  el.shadowRoot.querySelector('details').open=true
  await el.refresh()
  const sec=el.shadowRoot.querySelectorAll('section')[fields.indexOf(k)]
  sec?.scrollIntoView({block:'center'})
 }
 function changeSpec(spec){
  const el=$('#semanticEditor')
  el.spec=spec;el.change(spec)
  if(el.shadowRoot.querySelector('details').open)el.refresh()
 }
 function bindChanges(tools,apply){
  button(tools,'应用修改',apply)
  tools.addEventListener('input',()=>{host.applyPending=apply})
 }
 function details(p){
  host.applyPending=null
  info.replaceChildren()
  if(!p){info.textContent='选择节点查看内容和原文依据。虚线表示引用，点击可回查来源版本。';return}
  make(info,'strong',null,p.group+' · '+p.label)
  if(p.warning)make(info,'p',null,'来源版本已变化、不可用或本地项已变化，请复核。不会自动换版。')
  if(p.ref){
   const a=make(info,'a',null,p.incoming?' 查看引用方 ↗':' 查看来源版本 ↗')
   a.href=p.knowledge?'/知识库.html?model='+encodeURIComponent(p.ref.id)+'&rev='+encodeURIComponent(p.ref.version):'/模型目录.html?knowledgeRef='+encodeURIComponent(p.ref.id)+'&v='+encodeURIComponent(p.ref.version)+'#business'
   a.target='_blank';a.rel='noopener'
   if(p.link?.note)make(info,'p',null,'本模型补充 · '+p.link.note)
  }
  if(p.asset){
   const asset=make(info,'div')
   asset.innerHTML=linkTo(p.asset)
   if(asset.firstChild?.dataset?.hist){
    const a=make(asset,'a',null,p.asset.name+' ↗')
    a.href='/知识库.html?history='+encodeURIComponent(asset.firstChild.dataset.hist)
    a.target='_blank';a.rel='noopener';asset.firstChild.remove()
   }
  }
  const id=p.group==='术语'&&p.x?p.x.term_node_id:p.x?.node_id||p.id
  const refs=(definition.sources||[]).filter(x=>x.node_id===id||p.local&&x.target[1]===p.group&&x.target[2]===p.label)
  for(const x of refs){
   const fold=make(info,'details')
   make(fold,'summary',null,(x.ai?'AI 提取 · ':'原文 · ')+x.name+' v'+x.version+' · '+x.location)
   make(fold,'p',null,x.value)
   if(x.ai)make(fold,'small',null,x.ai.reason+' · '+x.ai.trace)
  }
  if(m.published_at&&id&&!p.ref)button(info,'查看依据',()=>evidence(m,{id,title:p.label}))
  if(!editable)return
  const tools=make(info,'div','ma-tools')
  if(p.selector){
   const row=$(p.selector).children[p.i]
   const inputs=row?[...row.querySelectorAll('input,select')]:[]
   let name
   if(p.group==='概念'&&inputs[0]){
    name=make(tools,'input');name.value=inputs[0].value;name.setAttribute('aria-label','画布概念名称')
   }
   const source=p.group==='概念'?inputs[1]:p.group==='关系'?inputs[1]:p.group==='约束规则'?inputs[2]:null
   if(source){
    const field=make(tools,'input');field.value=source.value
    field.placeholder=p.group==='概念'?'业务粒度':p.group==='关系'?'关系名称':'约束说明'
    field.setAttribute('aria-label',field.placeholder)
    bindChanges(tools,async()=>{
     if(name&&!name.value.trim())throw Error('概念名称不能为空。')
     if(name&&inputs[0].value!==name.value.trim()){
      inputs[0].value=name.value.trim()
      for(const evt of ['input','change'])inputs[0].dispatchEvent(new Event(evt,{bubbles:true}))
     }
     source.value=field.value.trim()
     for(const evt of ['input','change'])source.dispatchEvent(new Event(evt,{bubbles:true}))
     await refresh()
    })
   }
   button(tools,'定位编辑',()=>jump(row))
  }
  if(p.local&&!refs.length||p.link){
   const field=make(tools,'input');field.maxLength=500
   field.value=p.local?p.label:p.link.note||''
   field.setAttribute('aria-label',p.local?'本地语义说明':'本模型补充说明')
   bindChanges(tools,async()=>{
    const spec=structuredClone($('#semanticEditor').spec),part=spec[p.group]
    const text=field.value.trim()
    if(p.local){
     if(!text||part.local.some((x,i)=>x===text&&i!==p.i))throw Error('请填写不重复的说明。')
     part.local[p.i]=text
    }else part.links[p.i].note=text
    changeSpec(spec);await refresh()
   })
  }
  if(p.local&&refs.length)make(info,'small',null,'此项有原文依据。需要改变含义时，请先核对原文，重新关联依据。')
  if(p.local||p.link)button(tools,'管理定义与引用',()=>focusSection(p.group))
 }
 function paint(){
  board.replaceChildren()
  const layout=make(board,'div','ma-tree')
  const root=make(layout,'div','ma-root',editable?$('#mName').value||'新模型':m.name)
  make(root,'small',null,(m.version_no?'v'+m.version_no+' · ':'')+(m.state||'草稿')+' · '+(editable?'可编辑':'只读'))
  make(root,'small',null,(definition.systems||[]).map(s=>s.name).join('、'))
  const visible=[...groups].filter(([k,items])=>k!=='属性'||items.length)
  root.style.gridRow='1 / span '+visible.length
  const filter=query.value.trim().toLowerCase()
  let active
  visible.forEach(([k,items],i)=>{
   const branch=make(layout,'section','ma-branch')
   branch.style.setProperty('--accent',colors[i])
   const head=make(branch,'div','ma-type')
   if(editable&&k==='跨模型与资产引用')button(head,'＋',()=>jump($('#asset').parentElement)).setAttribute('aria-label','添加资产引用')
   if(editable&&fields.includes(k))button(head,'＋',()=>{
    if(k==='概念'||k==='关系'){
     const key=k==='概念'?'Concept':'Relation'
     $('#add'+key).click()
     jump($(k==='概念'?'#concepts':'#relations').lastElementChild)
    }else return focusSection(k)
   }).setAttribute('aria-label','添加'+k)
   make(head,'b',null,k)
   const n=items.filter(p=>!p.link?.bind).length
   make(head,'small',null,items.length?(k==='跨模型与资产引用'?items.length+' 条':n+' 项'):definition.semantics?.[k]?.empty||'未定义')
   const lane=make(branch,'div','ma-lane')
   for(const p of items){
    if(filter&&!(p.group+p.label+(p.link?.note||'')).toLowerCase().includes(filter))continue
    const node=button(lane,(p.warning?'需复核 · ':'')+p.label,async()=>{await host.applyPending?.();selected=p.id;paint()},p.warning?'ma-warn':p.ref||p.asset?'ma-ref':'')
    node.dataset.node=p.id;node.setAttribute('aria-pressed',p.id===selected)
    if(p.id===selected){active=p;lane.scrollTop=node.offsetTop-4}
   }
   if(!lane.childElementCount)make(lane,'small','muted',items.length?'无匹配项':k==='跨模型与资产引用'?'暂无引用':definition.semantics?.[k]?.empty||'未定义')
  })
  details(active)
 }
 async function refresh(){
  const token=++seq
  try{
   const d=read()
   if(!d.sources)d.sources=m.definition?.sources||[]
   const result=await post('semantic-sections',{kind:'知识模型',id:m.id,data:d,atlas:true})
   if(seq!==token||!host.isConnected)return
   definition=d;collect(d,result);paint()
   note.textContent=''
   if(!network.hidden&&redraw)redraw()
  }catch(e){if(seq===token){board.replaceChildren();info.textContent='无法读取画布 · '+e.message}}
 }
 query.oninput=()=>{if(definition)paint()}
 refresh()
 return refresh
}
