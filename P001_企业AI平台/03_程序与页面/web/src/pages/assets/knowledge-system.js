window.knowledgeSystem=function({$,esc,opt,run,notice,api,post,pager,materials,state}){
 const request=(k,p={})=>post('library/'+k,p)
 const root=$('#systemTab'),drawer=$('#contentDrawer'),body=$('#contentBody')
 let mode='graph',scope='',page=0,focus='',data,groups,epoch=0
 const names={graph:'关系图',files:'附件',folder:'目录',tag:'标签'}
 const button=(el,title,fn,style='')=>{
  const b=document.createElement('button')
  b.textContent=title;b.className=style;b.onclick=run(fn);el.append(b);return b
 }
 const box=(el,cls='toolbar',html='')=>{const c=document.createElement('div');c.className=cls;c.innerHTML=html;el.append(c);return c}
 const arr=(g,k)=>g.groups.map(id=>groups.get(id)).filter(x=>x.kind===k)
 const folder=f=>arr(f,'folder')[0]
 const tags=f=>arr(f,'tag').map(x=>x.name)
 const ownerNames=f=>f.systems?.map(s=>s.name).join('、')||'未指定系统'
 const hint=f=>[ownerNames(f),f.name+' · v'+f.version,folder(f)?.path||'未归档',tags(f).join(' / '),...new Set(f.sources),f.summary].filter(Boolean).join('\n')
 const listOf=k=>data.groups.filter(x=>x.kind===k).sort((a,b)=>a.path.localeCompare(b.path,'zh'))
 const controls=root.querySelector('.km-views')
 const out=$('#contentStage')
 const selected=(s)=>{scope=s;focus='';page=0;return load()}
 const reset=()=>{$('#ownerFilter').value='';$('#contentQ').value='';return selected('')}
 const pin=(model,rev)=>({model,rev})
 const key=f=>({id:f.id,version:f.version})
 const opener=(el,title,x)=>{
  const a=document.createElement('a')
  a.textContent=title+' ↗';a.target='_blank';a.rel='noopener'
  a.href='/知识库.html?'+new URLSearchParams({model:x.model,rev:x.rev,node:x.node||''})
  el.append(a)
 }
 for(const [k,n] of Object.entries(names))button(controls,n,()=>{mode=k;draw()}).dataset.mode=k
 $('#contentQ').onkeydown=e=>{if(e.key==='Enter')$('#contentFind').click()}
 $('#contentFind').onclick=run(()=>{focus='';page=0;return load()})
 $('#contentReset').onclick=run(reset)
 $('#ownerFilter').onchange=run(()=>selected(''))
 $('#contentScope').onchange=run(e=>selected(e.target.value))
 $('#contentImport').onclick=()=>$('[data-tab=import]').click()
 $('#makeGroup').onclick=()=>groupEdit()
 $('#closeContent').onclick=()=>drawer.close()
 function open(title){
  body.replaceChildren()
  $('#contentTitle').textContent=title
  $('#contentAlert').hidden=true
  if(!drawer.open)drawer.showModal()
  drawer.scrollTop=0
 }
 async function load(){
  const i=++epoch
  const systemId=$('#ownerFilter').value
  const r=await request('list',{scope,page,focus,systemId,q:$('#contentQ').value})
  if(i!==epoch)return
  $('#ownerFilter').innerHTML=opt('','全部归属系统')+(r.systems||[]).map(x=>opt(x.id,x.name,x.id===systemId)).join('')
  data=r;groups=new Map(data.groups.map(g=>[g.id,g]));page=r.page
  $('#contentScope').innerHTML=opt('','全部资料')+opt('loose','未归档',scope==='loose')+Object.entries(r.kinds).map(([k,n])=>'<optgroup label="'+esc(n)+'">'+listOf(k).map(g=>opt(g.id,g.path,g.id===scope)).join('')+'</optgroup>').join('')
  draw()
 }
 function draw(){
  if(!data)return
  for(const el of controls.children)el.setAttribute('aria-pressed',el.dataset.mode===mode)
  out.replaceChildren()
  pager($('#contentPager'),data,p=>{page=p;return load()})
  const split=box(out,'km-split'),rail=box(split,'km-rail'),stage=box(split,'km-stage')
  if(['folder','tag'].includes(mode)){
   button(rail,'全部资料',()=>selected(''))
   if(mode==='folder')button(rail,'未归档',()=>selected('loose'))
   for(const g of listOf(mode)){
    const row=box(rail,'km-item')
    button(row,g.path,()=>selected(g.id),scope===g.id?'primary':'')
    button(row,'编辑',()=>groupEdit(g))
   }
   button(rail,'＋ 新建'+data.kinds[mode],()=>groupEdit({kind:mode}))
  }else rail.hidden=true
  if(scope&&groups.has(scope)){
   const g=groups.get(scope),bar=box(stage,'toolbar','<strong>'+esc(g.path)+'</strong>')
   button(bar,'编辑'+data.kinds[g.kind],()=>groupEdit(g))
   if(g.kind==='topic')button(bar,'关联模型',()=>topic(g))
  }
  if(!data.items.length){
   const empty=box(stage,'km-blank','<h2>'+(scope||focus||$('#contentQ').value?'没有匹配的资料':'从第一份资料开始')+'</h2><p>可先留存原件，稍后再添加目录、标签或模型依据。</p>')
   button(empty,'导入资料',()=>$('#contentImport').click(),'primary')
   if(scope||focus||$('#contentQ').value)button(empty,'清除筛选',reset)
   return
  }
  if(mode!=='graph'){
   for(const f of data.items){
    const row=box(stage,'km-file')
    const detail=box(row,'km-detail','<b>'+esc(f.name)+'</b>　v'+f.version+' · '+f.count+' 个片段<p>'+esc(ownerNames(f))+'　'+esc(folder(f)?.path||'未归档')+'　'+esc(tags(f).join(' / '))+'</p>')
    detail.title=hint(f)
    button(row,'查看与管理',()=>inspect(f))
   }
   return
  }
  const index=new Map(),limits=data.limits
  for(const f of data.items){
   const group=groups.get(scope)||arr(f,'topic')[0]||folder(f)||arr(f,'tag')[0]||{id:'loose',name:'未归档'}
   const key=JSON.stringify([group.id,f.systems?.map(s=>s.id)])
   if(!index.has(key))index.set(key,{group,files:[]})
   index.get(key).files.push(f)
  }
  const clusters=[],links=[],colors=['#198e86','#547eda','#a071ca','#da8233','#d05e60']
  for(const {group:g,files} of index.values()){
   for(let i=0;i<files.length;i+=limits.neighbors){
    const subset=files.slice(i,i+limits.neighbors)
    const sub=files.slice(0,limits.summaries).map(hint).join('\n')
    const children=subset.map((file,j)=>({id:file.id,title:file.name,color:colors[j%colors.length],tip:hint(file),file}))
    clusters.push({main:{id:g.id+'_'+clusters.length,systems:files[0].systems,group:g,files,title:g.name,count:files.length,tip:g.name+' · 本页 '+files.length+' 份\n'+sub},children})
   }
  }
  const placed=new Map(clusters.flatMap((c,i)=>c.children.map(n=>[n.id,i])))
  const linkedTags=new Set()
  for(const f of data.items){
   for(const l of f.links)links.push({...l,from:f.id,to:l.dst,solid:placed.get(l.src)===placed.get(l.dst),title:data.links[l.kind],tip:l.note})
   for(const other of data.items){
    if(other.id<=f.id)continue
    const common=tags(f).filter(t=>tags(other).includes(t))
    const pair=[placed.get(f.id),placed.get(other.id)].sort().join()
    if(common.length&&!linkedTags.has(pair)){
     linkedTags.add(pair)
     links.push({from:f.id,to:other.id,title:'共用标签',note:common.join('、'),both:true,solid:placed.get(f.id)===placed.get(other.id)})
    }
   }
  }
  const canvas=box(stage,'km-canvas'),foot=box(stage,'toolbar')
  function show(i){
   foot.replaceChildren()
   const count=limits.clusters
   window.knowledgeMap(canvas,{clusters:clusters.slice(i,i+count),links,esc,edge:linkInfo,select:n=>{
    if(n.owner){$('#ownerFilter').value=n.owner.id;return selected('')}
    if(n.file)return inspect(n.file)
    open(n.group.name)
    if(n.group.kind)button(body,'编辑'+data.kinds[n.group.kind],()=>groupEdit(n.group))
    if(n.group.kind==='topic')button(body,'关联模型',()=>topic(n.group))
    for(const f of n.files)button(box(body),f.name+' · v'+f.version,()=>inspect(f))
   }})
   foot.append('当前页 · 实线表示归属或簇内引用，虚线表示跨簇引用或共用标签')
   if(i)button(foot,'上一组',()=>show(i-count))
   if(i+count<clusters.length)button(foot,'下一组',()=>show(i+count))
  }
  show(0)
 }
 function linkInfo(l){
  open(l.title)
  box(body,'km-note',esc(l.note))
  for(const f of data.items.filter(f=>[l.from,l.to].includes(f.id)))button(box(body),f.name,()=>inspect(f))
 }
 function groupEdit(g={}){
  open(g.id?'编辑分类':'新建分类')
  const form=box(body,'km-stack','<label>分类类型<select id="groupType">'+Object.entries(data.kinds).map(([k,t])=>opt(k,t,g.kind===k)).join('')+'</select></label><label>名称<input id="groupName" value="'+esc(g.name)+'"></label><label>上级文件夹<select id="parentFolder">'+opt('','根目录')+listOf('folder').filter(x=>x.id!==g.id).map(x=>opt(x.id,x.path,x.id===g.parent)).join('')+'</select></label>')
  const type=$('#groupType')
  type.disabled=!!g.id
  type.onchange=()=>$('#parentFolder').parentNode.hidden=type.value!=='folder'
  type.onchange()
  button(form,'保存分类',async()=>{
   await request('group',{id:g.id||'',name:$('#groupName').value,kind:type.value,parent:type.value==='folder'?$('#parentFolder').value:''})
   drawer.close();await load()
  },'primary')
 }
 function confirmAt(el,label,fn){
  const line=box(el)
  button(line,'确认'+label,async()=>{await fn();line.remove()},'primary')
  button(line,'取消',()=>line.remove())
 }
 async function bindings(el,f){
  const r=await request('attachments',{id:f.id})
  el.replaceChildren()
  box(el,'km-head','模型依据 · '+r.items.length)
  for(const x of r.items){
   const info=box(el,'km-note')
   opener(info,x.model_name+' v'+x.rev+' · '+x.label,x)
   box(info,'muted',esc([x.state,r.types[x.kind],x.origin||'人工挂载',x.version?'文件 v'+x.version:'主题',x.location,x.review?'需复核':''].filter(Boolean).join(' · ')))
   if(x.quote)box(info,'km-quote',esc(x.quote))
   if(x.id&&x.canDetach)button(info,'解除绑定',()=>confirmAt(info,'解除',async()=>{await request('unbind',{id:x.id,confirmed:true});await bindings(el,f);await load()}))
  }
  if(!data.models.length){box(el,'muted','暂无生效的知识模型，可先管理资料。');return}
  const form=box(el,'km-stack','<select aria-label="选择知识模型">'+opt('','选择已发布的知识模型')+data.models.map((m,i)=>opt(i,m.name+' v'+m.version_no)).join('')+'</select><select aria-label="绑定节点"></select><select aria-label="绑定类型">'+Object.entries(data.types).map(([k,n])=>opt(k,n,k==='evidence')).join('')+'</select>')
  const [model,node,kind]=form.children
  const target=()=>{const m=data.models[model.value];if(!m)throw Error('请先选择已发布的模型。');return pin(m.id,m.version_no)}
  model.onchange=run(async()=>{
   node.innerHTML=''
   if(model.value==='')return
   const r=await request('nodes',target())
   node.innerHTML=opt('','选择模型节点')+r.items.map(n=>opt(n.id,n.kind+' · '+n.label)).join('')
  })
  const hint=box(form,'muted',f.version?'默认绑定整份文件，可在原文中选择片段。':'绑定主题不会自动采纳下属文件。')
  let n=-1
  form.pick=p=>{n=p?.n??-1;hint.textContent=p?'已选 '+p.location+' · '+p.text.slice(0,90):'已选择整份文件'}
  if(f.version)button(form,'改为整份文件',()=>form.pick())
  button(form,'确认挂载',async()=>{
   await request('bind',{...key(f),...target(),node:node.value,kind:kind.value,n,confirmed:true})
   await bindings(el,f);await load()
  },'primary')
 }
 function topic(g){
  open('主题 · '+g.name)
  return bindings(box(body,'km-section'),{id:g.id,version:0})
 }
 function preview(el,f,bindBox){
  const line=box(el,'toolbar','<input type="search" placeholder="搜索原文或位置">'),text=line.firstChild,parts=box(el,'km-parts'),pages=box(el)
  let token=0
  async function show(p=0){
   const id=++token,r=await post('documents/parts',{...key(f),q:text.value,page:p})
   if(token!==id)return
   parts.replaceChildren()
   for(const part of r.items){
    const row=box(parts,'km-note','<b>'+esc(part.location)+'</b><div class="km-quote">'+esc(part.text)+'</div>')
    if(bindBox)button(row,'选此片段',()=>{
     const form=bindBox.querySelector('.km-stack')
     if(!form?.pick)throw Error('请先发布知识模型。')
     form.pick(part);form.scrollIntoView({block:'center'})
    })
   }
   pager(pages,r,show)
  }
  button(line,'预览原文',()=>show());button(line,'下载原件',()=>materials.download(f))
  return show
 }
 async function inspect(f){
  open(f.name)
  const holder=box(body,'km-section')
  box(holder,'muted','归属系统 · '+esc(ownerNames(f)))
  box(holder,'muted',esc(f.original)+' · v'+f.version+' · '+f.count+' 个片段')
  const edit=box(holder,'km-stack','<label>显示名称<input value="'+esc(f.name)+'"></label><label>文件夹<select>'+opt('','未归档')+listOf('folder').map(x=>opt(x.id,x.path,f.groups.includes(x.id))).join('')+'</select></label>')
  const [label,dir]=edit.querySelectorAll('input,select')
  for(const k of ['tag','topic']){
   const line=box(edit,'toolbar','<strong>'+data.kinds[k]+'</strong>')
   for(const g of listOf(k))line.insertAdjacentHTML('beforeend','<label><input type="checkbox" value="'+esc(g.id)+'" '+(f.groups.includes(g.id)?'checked':'')+'>'+esc(g.name)+'</label>')
   if(!listOf(k).length)button(line,'＋ 新建',()=>groupEdit({kind:k}))
  }
  const bar=box(edit)
  button(bar,'保存归类',async()=>{
   await request('organize',{...key(f),name:label.value,groups:[dir.value,...[...edit.querySelectorAll(':checked')].filter(x=>x.type==='checkbox').map(x=>x.value)].filter(Boolean)})
   drawer.close();await load();notice('归类已保存，原件及绑定保留。')
  },'primary')
  button(bar,'定位到'+(folder(f)?'目录':tags(f).length?'标签':'全库'),async()=>{
   drawer.close();mode=folder(f)?'folder':tags(f).length?'tag':'files';scope=folder(f)?.id||arr(f,'tag')[0]?.id||''
   focus=f.id;$('#contentQ').value='';page=0;await load()
  })
  const bindBox=box(body,'km-section'),linkBox=box(body,'km-section','<h3>文件关系</h3>')
  for(const item of f.entries||[]){
   const a=document.createElement('a')
   a.href='/知识库.html?history='+encodeURIComponent('entries/'+item.id+'/versions/'+item.version_no)
   a.target='_blank';a.rel='noopener'
   a.textContent='条目依据 · '+item.preferred_name+' · 文件 v'+item.version+' · '+item.location+' ↗'
   linkBox.append(a)
  }
  for(const tag of arr(f,'tag'))button(linkBox,'共用标签 · '+tag.name,async()=>{drawer.close();mode='tag';$('#contentQ').value='';await selected(tag.id)})
  for(const l of f.incoming||[]){
   button(linkBox,l.other_name+' → '+data.links[l.kind]+' · '+l.note,()=>openFile(l.src))
  }
  const add=box(linkBox,'km-stack','<input placeholder="查找其他资料"><select aria-label="关联文件"></select><select aria-label="关系类型">'+Object.entries(data.links).map(([k,n])=>opt(k,n)).join('')+'</select><input placeholder="关联依据">')
  const [q,dest,kind,note]=add.children
  const fill=r=>{dest.innerHTML=opt('','请选择关联文件')+r.items.filter(x=>x.id!==f.id).map(x=>opt(x.id,x.name+' · v'+x.version)).join('')}
  fill(data)
  const search=box(add)
  async function find(p=0){const r=await request('list',{q:q.value,page:p});fill(r);pager(search,r,find)}
  button(add,'查找全库文件',()=>find())
  button(add,'添加文件关系',async()=>{await request('link',{src:f.id,dst:dest.value,kind:kind.value,note:note.value});drawer.close();await load()})
  for(const l of f.links){
   const row=box(linkBox,'km-note',esc(data.links[l.kind]+' → '+l.other_name+' · '+l.note))
   button(row,'查看文件',()=>openFile(l.dst))
   button(row,'解除关系',()=>confirmAt(row,'解除',async()=>{await request('unlink',{id:l.id,confirmed:true});drawer.close();await load()}))
  }
  const section=box(body,'km-section','<h3>内容预览</h3>')
  const show=preview(section,f,bindBox)
  await bindings(bindBox,f)
  if(holder.isConnected)await show()
 }
 async function openFile(id){
  const result=await request('list',{focus:id})
  if(!data){data=result;groups=new Map(result.groups.map(g=>[g.id,g]))}
  const f=result.items[0]
  if(!f)throw Error('资料已不可用。')
  return inspect(f)
 }
 async function passages(p=0){
  const r=await request('passages',{q:$('#question').value,page:p})
  const el=$('#matches')
  el.replaceChildren()
  box(el,'km-inline','资料原文 · 仅作依据 · 追踪号 '+esc(r.trace))
  if(!r.index_available)box(el,'km-note','全文索引不可用，本次仅核对已发布引用和精确原文。')
  for(const item of r.items){
   const row=box(el,'km-note',esc(item.name+' v'+item.version+' · '+item.location))
   box(row,'km-inline',esc(item.reasons.join(' · ')))
   box(row,'km-quote',esc(item.text))
   button(row,'查看来源',()=>openFile(item.id))
  }
  pager(box(el),r,passages)
 }
 return {load,inspect,passages,get ready(){return Boolean(data)},get limits(){return data.limits},selectGroup:selected,opener,preview,open,button,box,request,bindings,body,drawer,focusFile:openFile}
}
