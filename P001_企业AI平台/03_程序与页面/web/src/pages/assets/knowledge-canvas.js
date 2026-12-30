window.knowledgeCanvas=function({$,esc,run,api,notice,system,pager,post,linkTo}){
 const {button,box,request,body,open,opener}=system
 const types={concepts:'概念',properties:'属性',constraints:'约束',relations:'关系',references:'引用',mappings:'映射',terms:'术语'}
 const selectors={concepts:'#concepts',properties:'#props',constraints:'#limits',relations:'#relations',references:'#chosen',mappings:'#mapped',terms:'#concepts'}
 const colors={properties:'#279e86',constraints:'#d88836',mappings:'#8370bf',references:'#cc6686',terms:'#367fe7'}
 function build(d){
  const cs=[],links=[],all=[],byName=new Map()
  function point(kind,item,index,title){
   const p={id:item.node_id||kind+index,title,tip:types[kind]+' · '+title,kind,index,item,color:colors[kind]}
   all.push(p);return p
  }
  for(const [i,c] of d.concepts.entries()){
   if(!c.name)continue
   const main=point('concepts',c,i,c.name),group={main,children:[]}
   cs.push(group);byName.set(c.name,group)
   if(c.term_id)group.children.push(point('terms',{node_id:c.term_node_id,term_id:c.term_id,term_version:c.term_version},i,'术语 · '+(c.term_name||c.name)))
  }
  for(const kind of ['properties','constraints','mappings','references']){
   for(const [i,x] of (d[kind]||[]).entries()){
    const group=byName.get(x.concept)
    const title=(kind==='mappings'?x.table+'.'+x.field:x.name||x.asset_id)
    const pt=point(kind,x,i,types[kind]+' · '+(title||'待填写'))
    if(group)group.children.push(pt)
    else{
     let global=cs.find(c=>c.main.id==='global')
     if(!global){global={main:{id:'global',title:'模型范围',kind:'global'},children:[]};cs.push(global)}
     global.children.push(pt)
    }
   }
  }
  for(const [i,x] of d.relations.entries()){
   const a=byName.get(x.subject),b=byName.get(x.object)
   if(!a||!b)continue
   const line=point('relations',x,i,[x.predicate,x.cardinality].filter(Boolean).join(' · '))
   Object.assign(line,{from:a.main.id,to:b.main.id,solid:true})
   if(a===b)a.children.push(line)
   else links.push(line)
  }
  for(const c of cs)c.main.systems=d.systems||[]
  return {cs,links,all}
 }
 function panel(el,read,m,editable,initial){
  const bar=box(el),canvas=box(el,'km-canvas'),info=box(el,'km-inline'),extra=box(el)
  bar.innerHTML='<input type="search" placeholder="搜索概念、属性或关系"><select aria-label="定位语义节点"></select>'
  const [q,s]=bar.children
  let chosen=initial,view,items=[],offset=0
  const nodeInfo=p=>{
   if(!p||!p.item){info.textContent='选择节点或关系查看定义';return}
   const x=p.item
   const text={concepts:['业务粒度',x.granularity],properties:[x.concept||'模型范围',x.type,x.unit,x.required?'必填':'',x.multiple?'多值':''],
    constraints:[x.concept,x.property,x.kind,x.min,x.max],mappings:[x.system,x.table,x.field,x.label,'v'+x.version],
    references:[x.concept,x.relation,x.name,'v'+x.version],terms:[x.term_id,'v'+x.term_version],
    relations:['定义域 '+x.subject,'→ '+x.predicate+' →','值域 '+x.object,x.cardinality]}[p.kind]
   info.textContent=[p.title,...text].filter(t=>t!==''&&t!=null).join('　')
   if(editable)button(info,'定位编辑',()=>{
    const row=$(selectors[p.kind]).children[p.index]
    row?.scrollIntoView({block:'center'})
    row?.querySelector('input,select')?.focus({preventScroll:true})
   })
   if(p.kind==='references')info.insertAdjacentHTML('beforeend','　'+linkTo(x))
   if(p.kind==='mappings')info.insertAdjacentHTML('beforeend','　<a href="/数据接入.html" target="_blank" rel="noopener">查看来源 ↗</a>')
   if(p.kind==='terms'){
    const a=document.createElement('a');a.href='/知识库.html?history='+encodeURIComponent('entries/'+x.term_id+'/versions/'+x.term_version);a.target='_blank';a.rel='noopener';a.textContent=' 查看术语出处 ↗';info.append(a)
   }
   if(m.published_at&&x.node_id)button(info,'查看依据',()=>evidence(m,p))
  }
  function draw(){
   const pick=items.find(p=>p.id===chosen)
   const count=system.limits.clusters,neighbors=system.limits.neighbors
   const owner=view.cs.find(c=>c.main===pick||c.children.includes(pick)||pick?.from===c.main.id)
   const order=owner?[owner,...view.cs.filter(c=>c!==owner).sort((a,b)=>Number(b.main.id===pick.to)-Number(a.main.id===pick.to))]:view.cs
   const clusters=order.slice(offset,offset+count).map(c=>({main:c.main,children:[...c.children].sort((a,b)=>Number(b===pick)-Number(a===pick)).slice(0,neighbors)}))
   const shown=new Set(clusters.flatMap(c=>[c.main.id,...c.children.map(x=>x.id)]))
   const links=view.links.filter(l=>shown.has(l.from)&&shown.has(l.to))
   for(const c of clusters)for(const p of c.children)if(p.kind==='constraints'&&p.item.property){
    const a=c.children.find(t=>t.kind==='properties'&&t.item.name===p.item.property)
    if(a)links.push({from:p.id,to:a.id,title:'约束',both:false,point:p})
   }
   window.knowledgeMap(canvas,{clusters,links,esc,focus:chosen,select:n=>{
    if(n.owner){
     info.textContent='归属系统 · '+n.owner.name
     if(editable)button(info,'定位编辑',()=>$('#modelOwners').scrollIntoView({block:'center'}))
    }else if(n.item)select(n)
   },edge:l=>select(l.point||l)})
   extra.replaceChildren()
   extra.append('共 '+view.all.length+' 项 · 画布按当前范围展开，可在上方定位全部要素')
   if(offset)button(extra,'上一组',()=>{offset-=count;draw()})
   if(offset+count<order.length)button(extra,'下一组',()=>{offset+=count;draw()})
   nodeInfo(pick)
  }
  function select(p){chosen=p.id;s.value=chosen;offset=0;draw()}
  function options(){
   items=view.all.filter(p=>p.tip.toLowerCase().includes(q.value.trim().toLowerCase()))
   s.replaceChildren(...items.map(p=>new Option(p.tip,p.id)))
   if(!items.some(n=>n.id===chosen))chosen=items[0]?.id
   s.value=chosen||'';offset=0;draw()
  }
  s.onchange=()=>select(items[s.selectedIndex])
  q.oninput=options
  function refresh(){view=build(read());options()}
  if(editable){
   button(bar,'＋ 概念',()=>{$('#addConcept').click();$('#concepts').lastChild.querySelector('input').focus()})
   button(bar,'＋ 关系',()=>{$('#addRelation').click();$('#relations').lastChild.querySelector('select').focus()})
  }
  refresh()
  if(initial&&!view.all.some(x=>x.id===initial))notice('原节点无法定位，请核对版本。',true)
  return refresh
 }
 async function evidence(m,p){
  open(p.title+' · 依据')
  const el=box(body,'km-section')
  const r=await request('attachments',{model:m.id,rev:m.version_no})
  const refs=r.items.filter(x=>x.node===p.id)
  if(!refs.length)el.textContent='此节点暂无附件依据。'
  for(const x of refs){
   const row=box(el,'km-note')
   if(!x.name){row.textContent='附件不可用';continue}
   row.textContent=[x.name,x.version?'v'+x.version:'主题',r.types[x.kind],x.origin||'人工挂载',x.review?'资料已更新，请复核':'',x.location].filter(Boolean).join(' · ')
   if(x.quote)box(row,'km-quote',esc(x.quote))
   if(x.version){
    const f={id:x.asset,version:x.version}
    if(x.part>=0)button(row,'定位原文',async()=>{
     const {part}=await post('documents/locate',{...f,n:x.part})
     box(row,'km-quote',esc(part.location+' ｜ '+part.text))
    })
    system.preview(row,f)
   }
   const a=document.createElement('a')
   a.href='/知识库.html?'+new URLSearchParams(x.version?{file:x.asset}:{topic:x.asset})
   a.textContent='在知识体系中定位 ↗';a.target='_blank';a.rel='noopener';row.append(a)
  }
 }
 function overview(el,m,editable=false,read=()=>m.definition,initial){
  el.replaceChildren()
  return window.modelAtlas(el,{m,read,editable,initial,post,esc,run,linkTo,evidence,
    structure:box=>panel(box,read,m,editable,initial)})
 }
 async function show(m,initial){
  const el=$('#dialogContent')
  el.innerHTML='<div class="muted">语义画布 · 只读 · v'+m.version_no+' · '+esc(m.state)+'</div>'
  $('#dialogTitle').textContent=m.name
  $('#dialog').showModal()
  overview(el,m,false,()=>m.definition,initial)
 }
 function bind(m,read){
  const el=$('#meaningPanel')
  let refresh
  el.ontoggle=()=>{if(el.open){try{
    if(refresh)refresh()
    else refresh=overview(el.lastElementChild,m,true,()=>read().definition)
   }catch(e){notice(e.message,true)}}}
  const form=$('#dialogContent')
  const redraw=()=>{if(el.open&&refresh){try{refresh()}catch(e){notice(e.message,true)}}}
  form.onchange=e=>{if(!el.contains(e.target))redraw()}
  $('#semanticEditor').addEventListener('input',redraw)
  form.onclick=e=>{if(!e.composedPath().includes(el)&&e.target.tagName==='BUTTON')redraw()}
 }
 async function route(page=0){
  const r=await api('/api/coordination/knowledge',{method:'POST',body:JSON.stringify({q:$('#question').value,page})})
  const el=$('#matches')
  el.replaceChildren()
  box(el,'km-inline',esc(Object.entries(r.routes).map(([k,v])=>k+' → '+v).join('　')+' · 追踪号 '+r.trace))
  if(!r.total)box(el,'muted','未找到生效语义，可检索资料或补充建模。')
  for(const x of r.items){
   const row=box(el,'field',esc(x.category+' · '+x.label+' · '+x.provider+' · '+x.status))
   opener(row,x.name+' v'+x.rev,x)
  }
  pager(box(el),r,route)
 }
 return {bind,show,route,overview}
}
