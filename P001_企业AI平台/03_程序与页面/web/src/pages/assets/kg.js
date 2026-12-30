const $=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k])), B=(s,a,c='')=>'<button class="'+c+'" onclick="'+esc(a)+'">'+esc(s)+'</button>',opt=(ar,val)=>ar.map(([v,t])=>'<option value="'+esc(v)+'" '+(v==val?'selected':'')+'>'+esc(t)+'</option>').join(''),seg=(ar,v,fn)=>'<div class="seg">'+ar.map((t,i)=>B(t,fn+'('+i+')',v===i?'on':'')).join('')+'</div>',pill=(s,c='')=>'<span class="pill '+c+'">'+esc(s)+'</span>',dl=o=>'<dl>'+Object.entries(o).map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v??'未知')+'</dd></div>').join('')+'</dl>'
function modal(t,s){$('sheet').innerHTML='<div class="sheet"><div class="line"><h2>'+esc(t)+'</h2>'+B('关闭','closeSheet()','tiny')+'</div>'+s+'</div>';if(!$('sheet').open)$('sheet').showModal()}
function closeSheet(){$('sheet').close()}
let timer;function toast(t){$('toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',3200)}
const q=new URLSearchParams(location.search),embed=window!==top&&q.has("model"),saved=k=>JSON.parse(localStorage.getItem('p001.dev.kg:'+k)||'{}'),put=(k,v)=>localStorage.setItem('p001.dev.kg:'+k,JSON.stringify(v))
if(embed)document.body.classList.add('embedded')

let catalog,all,models,current,net,ledger,view=0,struct=false,root=0,to='',focus=0,rel=-1,page=0,tab=0,hide=[],fold=[],picked=[],multi=false,mark=null,zoom=1,px=0,py=0,back=[],paths=[],visible=[],partial=false,wide=false,waiting=false,allRows=false
const manage=()=>location.hash==='#manage',idx=()=>models.findIndex(x=>x===current),now=()=>new Date().toLocaleString('zh-CN',{hour12:false}),clean=x=>x.split(' · v')[0],attrKey=(o,f)=>'pref:'+JSON.stringify([o.id,o.v,f])
function prep(r){
 let nodes=[],edges=[],problems=[],g=r[9],objs=[],srcs=new Set()
 const issue=(msg,i)=>{if(!problems.some(x=>x.msg===msg))problems.push({msg,i})}
 for(let [i,n] of g.nodes.entries()){
 let o=catalog.biz.find(x=>x.name+' · v'+x.v+' · '+x.id===n.name);objs.push(o)
 if(o&&!o.active)issue(n.name+' · '+({disabled:'已停用',draft:'当前为草稿'}[o.owner_status]||'历史版本')+'，请核对锁定引用',i)
 if(!o){issue('找不到锁定版本 · '+n.name,i);continue}
 let groups=new Map()
 for(let [id,v,f,target] of o.refs){
 let k=id+'@'+v
 if(!groups.has(k))groups.set(k,[])
 groups.get(k).push([f,target])
 }
 if(!groups.size)issue(o.name+' 缺少来源映射',i)
 for(let [k,maps] of groups){
 const d=catalog.data.find(x=>x.id+'@'+x.v===k)
 if(!d){issue(o.name+' 来源版本不可用',i);continue}
 srcs.add(d.source+' · '+d.name+' v'+d.v)
 if(!o.identity?.length||!o.identity.every(a=>maps.some(m=>m[1]===a))){issue(o.name+' 缺少完整身份映射',i);continue}
 }
 }
 for(const e of g.edges){
  if(e.mid||!e.keys?.length||!e.keys.every(([a,b])=>objs[e.a]?.cols.includes(a)&&objs[e.b]?.cols.includes(b)))issue(e.label+' · 待核对匹配键或中间对象',e.a)
 }
 return {nodes,edges,problems,objs,srcs:[...srcs],types:g.nodes.map(n=>clean(n.name)),defs:g.edges}
}
// 只读知识结构使用已发布版本，不生成取数链路。
let knowledgeView
const knowledgeGraphLink=(id,v)=>'/知识图谱.html?knowledge='+encodeURIComponent(id)+'&v='+encodeURIComponent(v)+'#browse'
const versionLink=(type,id,v)=>'/知识库.html?history='+encodeURIComponent(type+'/'+id+'/versions/'+v)
const knowledgeButton=()=>B('知识模型图谱','chooseKnowledge()','soft')
async function getGraphJson(path){
 const response=await fetch(path,{cache:'no-store'})
 if(!response.ok)throw Error('读取失败 '+response.status)
 return response.json()
}
async function knRequest(kind,params){
 const r=await fetch('/api/knowledge/pages/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params)})
 const result=await r.json()
 if(!r.ok)throw Error(result.error?.message||'知识结构读取失败')
 return result
}
function knButton(parent,text,action){
 const btn=document.createElement('button')
 btn.textContent=text;btn.className='soft'
 btn.onclick=async()=>{btn.disabled=true;try{await action()}catch(ex){toast(ex.message)}finally{btn.disabled=false}}
 parent.append(btn)
}
function knPager(parent,r,go){
 if(r.page)knButton(parent,'上一页',()=>go(r.page-1))
 parent.append(' 第 '+(r.page+1)+' / '+(Math.ceil(r.total/r.size)||1)+' 页 ')
 if((r.page+1)*r.size<r.total)knButton(parent,'下一页',()=>go(r.page+1))
}
async function chooseKnowledge(){
 modal('已发布知识','<div class="flex" id="knTree"></div><div class="flex"><input type="search" id="knFilter" placeholder="查找模型或条目"><button id="knFind">搜索</button></div><div id="knItems"></div>')
 const head=$('knTree'),list=$('knItems'),filter=$('knFilter')
 let serial=0
 async function show(path=null,page=0){
  const seq=++serial
  const data=await knRequest(path?'tree':'models',{path,page,active:true,q:filter.value})
  if(serial!==seq)return
  head.replaceChildren();list.replaceChildren()
  knButton(head,'模型',()=>show())
  knButton(head,'系统',()=>show([]))
  path?.forEach((v,i)=>knButton(head,v||'未分类',()=>show(path.slice(0,i+1))))
  const level=path?['系统','模块','业务主题','知识条目'][path.length]:'知识模型'
  list.append(level+' · '+data.total+' 项')
  for(const item of data.items){
   const line=document.createElement('p')
   if(path&&path.length<3)knButton(line,(item.name||'未分类')+' · '+item.count,()=>show(path.concat(item.name)))
   else{
    const a=document.createElement('a')
    a.href=path?versionLink('entries',item.id,item.version_no):knowledgeGraphLink(item.id,item.version_no)
    a.textContent=(item.name||item.preferred_name)+' · '+(item.technical_name||'')+' v'+item.version_no
    line.append(a)
   }
   list.append(line)
  }
  if(!data.items.length)list.append(' · 暂无匹配内容')
  knPager(list,data,p=>show(path,p))
  $('knFind').onclick=()=>show(path).catch(e=>toast(e.message))
 }
 try{await show()}catch(e){list.textContent=e.message}
}
let knEpoch=0,knTrail=[]
async function loadKnowledge(node=null,page=0,direction='both',push=false){
 const id=q.get('knowledge'),v=q.get('v'),seq=++knEpoch
 if(!/^[a-z0-9_]+$/.test(id||'')||!/^\d+$/.test(v||''))throw Error('请选择知识模型及发布版本')
 const model=await knRequest('graph',{id,version:Number(v),node,page,direction})
 if(seq!==knEpoch)return
 if(model.id!==id||String(model.version_no)!==v||!model.published_at)throw Error('只可查看已发布的知识模型版本')
 const d=model.definition
 const nodes=d.concepts.map((c,i)=>({...c,t:i})),byName=new Map(nodes.map((c,i)=>[c.name,i]))
 const byId=new Map(nodes.filter(n=>n.node_id).map(n=>[n.node_id,n.t]))
 const edges=d.relations.map(r=>({...r,a:r.subject_id?byId.get(r.subject_id):byName.get(r.subject),b:r.object_id?byId.get(r.object_id):byName.get(r.object),label:r.predicate+' · '+r.cardinality}))
 if(!nodes.length||edges.some(e=>e.a==null||e.b==null))throw Error('模型定义不完整，请核对概念和关系')
 if(push&&knowledgeView)knTrail.push([net.nodes[root].name,knowledgeView.page,knowledgeView.direction])
 knowledgeView=model
 root=byName.get(model.center)
 struct=true
 net={nodes,edges}
 back=[];hide=[];fold=[];to=''
 refresh()
}
function knTools(){
 const m=knowledgeView,bar=$('knowledgeTools')
 if(knTrail.length)knButton(bar,'上一级',async()=>{const prev=knTrail.pop();try{await loadKnowledge(...prev)}catch(e){knTrail.push(prev);throw e}})
 const dir=document.createElement('select')
 dir.setAttribute('aria-label','关系方向')
 dir.innerHTML=opt([['both','全部方向'],['out','出向关系'],['in','入向关系']],m.direction)
 dir.onchange=()=>loadKnowledge(net.nodes[root].name,0,dir.value,true).catch(e=>toast(e.message))
 bar.append(dir)
 if(!m.whole)knPager(bar,m,p=>loadKnowledge(m.center,p,m.direction))
 knButton(bar,'搜索概念',()=>{
  modal('切换中心概念','<div class="flex"><input id="nodeQ" placeholder="搜索概念名称"><button id="nodeSearch">搜索</button></div><div id="nodeList"></div>')
  const found=$('nodeList')
  let serial=0
  async function run(p=0){
   const seq=++serial
   const results=await knRequest('graph',{id:m.id,version:m.version_no,search:true,q:$('nodeQ').value,page:p})
   if(seq!==serial)return
   found.replaceChildren()
   for(const item of results.items)knButton(found,item.name,async()=>{await loadKnowledge(item.name,0,'both',true);closeSheet()})
   if(!results.total)found.textContent='未找到匹配概念。'
   knPager(found,results,run)
  }
  $('nodeSearch').onclick=()=>run().catch(e=>toast(e.message))
  return run()
 })
}
function paintKnowledge(){
 if(knowledgeView.whole)explore()
 else{
  partial=false
  paths=net.edges.map((e,i)=>({ns:[e.a,e.b],es:[i]}))
 }
 const m=knowledgeView,items=net.nodes.map((c,i)=>[i,c.name])
 document.title=m.name+' · 知识结构 v'+m.version_no
 $('app').innerHTML='<div class="title"><div class="flex"><h1>'+esc(m.name)+' · v'+esc(m.version_no)+'</h1>'+pill('知识结构 · 只读','blue')+pill(m.state)+'</div><div class="flex">'+knowledgeButton()+'<a href="/知识图谱.html#browse">业务图谱</a></div></div>'+
 '<div class="layout"><div class="board"><div class="tools flex" id="knowledgeTools"></div>'+(m.whole?'<div class="tools flex"><label>起点 <select aria-label="起点" onchange="center(+this.value)">'+opt(items,root)+'</select></label><label>终点 <select aria-label="终点" onchange="to=this.value;refresh()">'+opt([['','直接关联'],...items.map(([i,n])=>['n'+i,n])],to)+'</select></label>'+(back.length?B('返回上个中心','restore()','link'):'')+'</div>':'<div class="tools">中心 · '+esc(net.nodes[root].name)+' · 本页 '+net.edges.length+' / '+m.total+' 条关联</div>')+
 '<div class="stage" id="stage"></div><div class="line foot"><span>全模型 '+m.nodes+' 个概念 · '+m.edges+' 条关系</span><span>'+(partial?'已达到探索限制 · ':'')+(paths.length?'找到 '+paths.length+' 条路径':to?'当前范围未找到有向路径':'起点没有出向关系')+'</span></div>'+
 '<details class="tools"><summary>查看路径清单</summary>'+paths.map((p,i)=>'<p>'+B(p.es.map((k,j)=>(j?'':net.nodes[p.ns[0]].name)+' → '+net.edges[k].label+' → '+net.nodes[p.ns[j+1]].name).join(''),'mark='+i+';selectEdge('+p.es.at(-1)+')','link')+'</p>').join('')+'</details></div><div id="info" class="side"></div></div>'
 knTools();draw()
}
function drawKnowledge(){
 graph($('stage'))
 const m=knowledgeView,d=m.definition,c=net.nodes[focus],e=net.edges[rel]
 const matches=x=>x.concept_id?x.concept_id===c.node_id:!x.concept||x.concept===c.name
 const lines=(rows,label)=>rows.filter(matches).map(x=>typeof x==='string'?x:label(x)).join('、')||'未定义'
 const pin=versionLink('models',m.id,m.version_no)
 const nodePin='/知识库.html?'+new URLSearchParams({model:m.id,rev:m.version_no,node:(e||c).node_id||''})
 const evidence='<h3>版本依据</h3>'+dl({发布时间:m.published_at,模型依据:d.evidence||'见版本引用与映射',修订说明:d.change_note||'无'})+'<a target="_blank" rel="noopener" href="'+pin+'">查看该版本与引用来源 ↗</a>'
 const citations=(d.sources||[]).filter(x=>e?x.target[0]===e.subject&&x.target[2]===e.predicate&&x.target[3]===e.object:x.target[0]===c.name)
 const material=citations.map(x=>'<p>'+esc(x.target.filter(Boolean).join(' · ')+' ｜ '+(x.ai?.claim||x.value))+'<br>'+esc(x.name+' v'+x.version+' · '+x.location)+'</p>').join('')
 const relations=net.edges.map((r,i)=>r.a===focus||r.b===focus?'<p>'+B(r.subject+' → '+r.label+' → '+r.object,'selectEdge('+i+')','link')+'</p>':'').join('')
 $('info').innerHTML=(e?pill('关系依据','blue')+'<h2>'+esc(e.predicate)+'</h2>'+dl({起点:e.subject,终点:e.object,基数:e.cardinality})+B('查看起点','selectNode('+e.a+')','link')+B('查看终点','selectNode('+e.b+')','link'):
 pill('知识概念','blue')+'<h2>'+esc(c.name)+'</h2>'+(focus===root?'':B('设为起点','center('+focus+')','soft'))+
 (c.term_id?'<p><a target="_blank" rel="noopener" href="'+versionLink('entries',c.term_id,c.term_version)+'">术语定义 v'+esc(c.term_version)+' ↗</a></p>':'')+
 dl({粒度:c.granularity||'未定义',属性:lines(d.properties,x=>[x.name,x.type,x.unit,x.required?'必填':'',x.multiple?'多值':''].filter(Boolean).join(' · ')),
  约束:lines(d.constraints,x=>[x.name,x.kind,x.property,x.min!==''&&x.min!=null?'下限 '+x.min:'',x.max!==''&&x.max!=null?'上限 '+x.max:''].filter(Boolean).join(' · ')),
  来源映射:lines(d.mappings,x=>[x.system,x.table+'.'+x.field,x.label,'v'+x.version].filter(Boolean).join(' · ')),
  引用:lines(d.references,x=>(x.name||x.asset_id)+' · v'+x.version)})+(relations?'<h3>相关关系</h3>'+relations:''))+'<p><a target="_blank" rel="noopener" href="'+esc(nodePin)+'">模型画布 · 查看依据 ↗</a></p>'+evidence+material
}
async function load(){
 const get=getGraphJson
 catalog=await get('/api/graph/catalog')
 const termData=await get('/api/brain/terms')
 catalog.aliases=termData.terms.filter((t,i,all)=>t.enabled&&all.findIndex(x=>x.id===t.id)===i)
 all=catalog.models.map(({row:r,...info})=>({...info,id:r[15].id,name:r[0]+' v'+r[8]+(r[2]===3?' · 历史':''),r}))
 if(embed&&q.get('model')==='local'&&parent.structure10)all.unshift({id:'local',name:'当前模型 · 结构预览',r:parent.structure10,local:true})
 models=all
 let ix=models.findIndex(x=>x.id===(current?.id||q.get('model')||(!embed&&all.length?sessionStorage.getItem('kgSelection'):'')))
 if(ix<0&&(q.has('model')||!all.length||current)){$('app').innerHTML='<h2>暂无对应的发布版本</h2>'+(embed?'':knowledgeButton());return}
 choose(ix>=0?ix:0)
 if(q.has('lines')){view=1;struct=true;reset()}
 return current.data.problems.length?'有待核对项':'已准备 '+current.data.types.length+' 个对象 · '+current.data.defs.length+' 条关系'
}
function choose(i){
 current=models[i];if(!embed)sessionStorage.setItem('kgSelection',current.id)
 ledger=current.local?{}:saved(current.id);ledger.logs??=[];ledger.chains??=[];ledger.resolved??=[]
 // The graph opens on the semantic structure. Instance data is a separate,
 // explicit view so a graph page never silently presents a snapshot as live facts.
 struct=true;tab=0;view=0;reset(true)
}
function reset(initial=false){
 let d=prep(current.r)
 if(initial===true&&!d.nodes.length)struct=true
 for(const c of current.checks||[])if(c.severity==='阻断')d.problems.push({msg:c.node+' · '+c.actual,i:Math.max(0,current.r[9].nodes.findIndex(n=>n.name===c.node))})
 current.data=d
 net=struct?{nodes:d.types.map((name,t)=>({name,t,obj:d.objs?.[t],attrs:{业务角色:current.r?.[9].nodes[t].type||name,身份属性:d.objs?.[t]?.identity?.join('、')||'见定义'}})),edges:d.defs.map((e,i)=>({...e,id:'定义 '+(i+1),def:i}))}:d
 root=Math.max(0,net.nodes.findIndex((_,i)=>net.edges.some(e=>e.a===i)));focus=root;rel=-1;to=!struct&&current.target!=null?'n'+current.target:''
 mark=null;hide=[];fold=[];picked=[];back=[];page=0;allRows=false;multi=false;zoom=1;px=py=0;paint()
}
function heading(){
 let d=current.data
 return '<div class="title"><div class="flex"><h1>'+(manage()?'图谱管理':'图谱浏览')+'</h1>'+pill(current.local?'未发布 · 仅结构':'业务结构','blue')+pill(d.problems.length?'部分需核对':d.types.length?'已加载定义':'暂无定义',d.problems.length?'amber':'')+'</div><div class="flex">'+(embed?'':knowledgeButton())+B(manage()?'浏览图谱':'管理图谱',"location.hash=manage()?'browse':'manage'",'soft')+'</div></div>'+
 '<div class="panel filters flex"><label>业务模型<select id="model" onchange="choose(+this.value)"><optgroup label="本站模型">'+opt(all.map((x,i)=>[i,x.name]),idx())+'</optgroup></select></label>'+
 (manage()?'':seg(['临时取样','业务结构'],+struct,'typeView'))+
 '<span class="right sub">'+(current.local?'结构预览':'锁定版本 · '+esc(current.r[15].scene||'默认场景'))+'</span>'+(current.local?'':B('业务画像',"brainAssets('profile')",'soft')+B('活动感知',"brainAssets('activity')",'soft'))+B('按业务问题查找','scene()','link')+'</div>'
}
function typeView(i){
 if(i){struct=true;reset();return}
 if(current.local)return toast('草稿只能查看结构')
 return ModelSamples.view('graph',{model_id:current.id,version:current.r[8],path_id:current.path_id})
}
function paint(){if(knowledgeView)return paintKnowledge();document.title=(manage()?'图谱管理':'图谱浏览')+' · 雷神企业智能中枢';$('app').innerHTML=heading()+(manage()?management():browse());if(!manage())draw()}
window.onhashchange=()=>{document.body.classList.remove('expanded');if(current)paint()}

function explore(){
 paths=[];partial=false;let count=0
 if(!net.nodes.length)return
 let queue=[{ns:[root],es:[]}],max=to?8:1
 while(queue.length){
 let p=queue.shift(),a=p.ns.at(-1)
 if(fold.includes(a))continue
 let next=net.edges.map((e,i)=>[e,i]).filter(([e])=>e.a===a&&!hide.includes(e.b)&&(!p.ns.includes(e.b)||struct&&p.es.length===0))
 if(p.es.length>=max){if(next.length&&to)partial=true;continue}
 for(let [e,i] of next){
 if(++count>3500||paths.length>=180){partial=true;return}
 let n={ns:p.ns.concat(e.b),es:p.es.concat(i)}
 if(!to||to==='n'+e.b||to==='t'+net.nodes[e.b].t)paths.push(n)
 else queue.push(n)
 }
 }
}
function browse(){
 explore()
 let n=net.nodes,items=n.map((x,i)=>[i,x.name+' · '+current.data.types[x.t]])
 let targets=opt([['','直接关联']],to)+'<optgroup label="目标类型">'+opt(current.data.types.map((x,i)=>['t'+i,x]),to)+'</optgroup><optgroup label="具体终点">'+opt(items.map(([i,t])=>['n'+i,t]),to)+'</optgroup>'
 return '<div class="layout"><div class="board"><div class="tools line">'+seg(['关系图','线路图','明细表'],view,'switchView')+'<div class="flex">'+B('链路草稿 '+ledger.chains.length,'drafts()','link')+B(wide?'退出全屏':'全屏','fullscreen()','tiny')+'</div></div>'+
 (n.length?'<div class="flex tools" style="padding-top:0"><input type="search" placeholder="搜索名称或编码" style="width:145px" oninput="search(this)" onkeydown="if(event.key===&quot;Enter&quot;) goFirst()"><select aria-label="起点" id="start" style="max-width:210px" onchange="center(+this.value)">'+opt(items,root)+'</select><span class="sub">至</span><select aria-label="终点" style="max-width:210px" onchange="to=this.value;refresh()">'+targets+'</select></div>':'')+
 '<div class="stage" id="stage"></div><div class="line foot"><span>'+(partial?'已找到 '+paths.length+' 条 · 已达到探索限制':paths.length+' 条路线')+' · '+new Set(paths.map(p=>p.ns.at(-1))).size+' 个终点</span><div class="flex">'+(back.length?B('返回上个中心','restore()','link'):'')+B(multi?'结束多选':'多选','multi=!multi;picked=[];paint()','link')+(picked.length?B('隐藏所选','hidePicked()','link'):'')+(hide.length||fold.length?B('恢复显示','hide=[];fold=[];refresh()','link'):'')+B('全部节点','allRows=true;page=0;switchView(2)','link')+'</div></div></div><div id="info" class="side"></div></div>'
}
function search(el){let list=Array.from($('start').options).filter(x=>{x.hidden=!x.text.toLowerCase().includes(el.value.trim().toLowerCase());return !x.hidden});$('start').selectedIndex=list[0]?.index??-1}
function goFirst(){if($('start').selectedIndex>=0)center(+$('start').value);else toast('当前模型中没有匹配项')}
function switchView(i){view=i;page=0;if(i!==2)allRows=false;paint()}
function refresh(){mark=null;focus=root;rel=-1;page=0;zoom=1;px=py=0;allRows=false;paint()}
function center(i){if(knowledgeView&&!knowledgeView.whole)return loadKnowledge(net.nodes[i].name,0,'both',true).catch(e=>toast(e.message));back.push({root,to,zoom,px,py});root=i;to='';fold=fold.filter(x=>x!==i);view=0;refresh()}
function restore(){let s=back.pop();root=focus=s.root;to=s.to;zoom=s.zoom;px=s.px;py=s.py;view=0;rel=-1;mark=null;allRows=false;paint()}
function hidePicked(){hide=[...new Set(hide.concat(picked.filter(i=>i!==root)))];picked=[];multi=false;refresh()}
function fullscreen(){wide=document.body.classList.toggle('expanded');paint()}
function selectNode(i){if(multi){picked=picked.includes(i)?picked.filter(j=>j!==i):picked.concat(i);paint();return}focus=i;rel=-1;draw()}
function selectEdge(i){rel=i;draw()}
function route(i){mark=i;focus=paths[i].ns.at(-1);rel=-1;switchView(0)}
function draw(){
 if(knowledgeView)return drawKnowledge()
 let s=$('stage'),n=net.nodes
 if(!n.length){s.innerHTML='<div class="empty">当前范围尚无结构定义<br>'+B('查看准备详情','location.hash="manage"','soft')+'</div>';$('info').innerHTML='切换到业务结构查看定义';return}
 let ps=paths.slice(page*12,page*12+12)
 let pager=k=>k>12?'<div class="line foot">'+(page?B('上一页','page--;draw()'):'')+' 第 '+(page+1)+' / '+Math.ceil(k/12)+' 页 '+((page+1)*12<k?B('下一页','page++;draw()'):'')+'</div>':''
 if(!view)graph(s)
 if(view===1)s.innerHTML='<div class="routes">'+(ps.map((p,j)=>{let i=j+page*12;return '<div class="trip" style="--ink:'+['#1d61dc','#078e80','#8154cd'][i%3]+'"><div class="line"><b style="color:var(--ink)">线路 '+(i+1)+' · '+p.es.length+' 段</b><div class="flex">'+B('网图定位','route('+i+')','link')+B('保存为业务取数链路','savePath('+i+')','soft tiny')+'</div></div><div class="stops">'+p.ns.map((a,j)=>(j?'<button class="track" onclick="selectEdge('+p.es[j-1]+')">'+esc(net.edges[p.es[j-1]].label)+'</button>':'')+B(n[a].name,'selectNode('+a+')','stop '+(focus===a||picked.includes(a)?'hot':''))).join('')+'</div></div>'}).join('')||'<div class="empty">当前可见范围未找到线路</div>')+'</div>'+pager(paths.length)
 if(view===2){
 let ids=n.map((_,i)=>i).filter(i=>!hide.includes(i))
 let rows=allRows?ids.slice(page*12,page*12+12).map(i=>[i]):ps.map(p=>p.ns)
 s.innerHTML='<div class="tools">'+B(allRows?'查看当前路线':'查看全部节点','allRows=!allRows;page=0;draw()','link')+'</div><table><tr><th>'+(allRows?'类型':'路线')+'</th><th>对象</th><th>操作</th></tr>'+rows.map((a,j)=>'<tr><td>'+esc(allRows?current.data.types[n[a[0]].t]:j+1+page*12)+'</td><td>'+a.map(i=>B(n[i].name,'selectNode('+i+')','link')).join(' › ')+'</td><td>'+(allRows?B('聚焦','center('+a[0]+')','tiny'):B('定位','route('+(j+page*12)+')','tiny'))+'</td></tr>').join('')+'</table>'+pager(allRows?ids.length:paths.length)
 }
 inspect()
}
function graph(s){
 let levels=new Map([[root,0]]),chosen=paths[mark],subset=knowledgeView&&!knowledgeView.whole?paths.slice():paths.slice(0,24)
 if(chosen&&!subset.includes(chosen))subset.unshift(chosen)
 for(let p of subset)p.ns.forEach((a,j)=>levels.set(a,Math.max(j,levels.get(a)||0)))
 if(knowledgeView&&!knowledgeView.whole){
  const incoming=new Set(net.edges.filter(e=>e.b===root&&e.a!==root).map(e=>e.a))
  for(const id of levels.keys())levels.set(id,id===root?Number(incoming.size>0):incoming.has(id)?0:1+Number(incoming.size>0))
 }
 let groups=[],pos={},cols=['#245fda','#087e76','#8252bd','#a36616']
 levels.forEach((k,i)=>(groups[k]??=[]).push(i))
 let W=Math.max(760,groups.length*248),H=Math.max(390,Math.max(...groups.map(g=>g?.length||0))*105+80)
 groups.forEach((g,k)=>g.forEach((i,j)=>pos[i]=[groups.length===1?W/2:107+k*(W-214)/(groups.length-1),H/2+(j-(g.length-1)/2)*105]))
 let edges=[...new Set(subset.flatMap(p=>p.es))]
 s.innerHTML='<svg viewBox="0 0 '+W+' '+H+'"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path fill="#7094c7" d="M0 0L10 5L0 10Z"/></marker></defs><g id="world">'+edges.map(i=>{
 let e=net.edges[i],[x,y]=pos[e.a],[u,v]=pos[e.b],a=x+75,b=u-75,m=(a+b)/2,h=(y+v)/2,d='M'+a+' '+y+' C'+m+' '+y+' '+m+' '+v+' '+b+' '+v
 if(groups.length>2&&u-x>1.4*(W-214)/(groups.length-1)){let sign=y<v?-1:1;h=sign>0?H-44:44;d='M'+x+' '+(y+sign*33)+' Q'+x+' '+h+' '+(x+75)+' '+h+' L'+(u-75)+' '+h+' Q'+u+' '+h+' '+u+' '+(v+sign*33)}
 if(x===u){h=y-99;d='M'+(x-48)+' '+(y-33)+' C'+(x-74)+' '+(y-118)+' '+(x+74)+' '+(y-118)+' '+(x+48)+' '+(y-33)}
 let hi=rel===i||chosen?.es.includes(i)
 return '<g class="edge" onclick="selectEdge('+i+')"><path d="'+d+'" fill="none" stroke="transparent" stroke-width="18"/><path d="'+d+'" marker-end="url(#arrow)" fill="none" stroke="'+(hi?'#1d60db':'#91acd2')+'" stroke-width="'+(hi?3:1.8)+'"/><text x="'+m+'" y="'+(h-8)+'" text-anchor="middle" font-size="13" fill="#49658d" stroke="#f8fbff" stroke-width="5" paint-order="stroke">'+esc(e.label)+'</text></g>'}).join('')+
 Array.from(levels.keys()).map(i=>{let n=net.nodes[i],[x,y]=pos[i],c=cols[n.t%4],hi=picked.includes(i)||focus===i&&rel<0||chosen?.ns.includes(i)
 return '<g class="node" transform="translate('+x+' '+y+')" onclick="selectNode('+i+')"><title>'+esc(n.name)+'</title><rect x="-75" y="-33" width="150" height="66" rx="14" fill="'+(hi?c+'11':'white')+'" stroke="'+c+'" stroke-width="'+(hi?2.8:1.1)+'"/><text y="-8" text-anchor="middle" font-size="12" fill="'+c+'">'+esc((knowledgeView?'知识概念':struct?'业务对象':current.data.types[n.t]).slice(0,11))+'</text><text y="15" text-anchor="middle" font-weight="bold" font-size="16" fill="#1b3559">'+esc(n.name.length>10?n.name.slice(0,9)+'…':n.name)+'</text></g>'}).join('')+'</g></svg><div class="float">'+B('−','scale(.8)')+'<small id="percent"></small>'+B('＋','scale(1.25)')+B('适应','zoom=1;px=py=0;transform()')+'</div>'+(paths.length>24?'<small>网图预览部分线路，完整已找到清单见'+(knowledgeView?'路径清单':'线路图')+'</small>':'')
 let svg=s.querySelector('svg')
 function transform(){ $('world').setAttribute('transform','translate('+(px+W/2)+' '+(py+H/2)+') scale('+zoom+') translate('+(-W/2)+' '+(-H/2)+')');$('percent').textContent=Math.round(zoom*100)+'%'}
 window.transform=transform;transform()
 svg.onwheel=e=>{e.preventDefault();scale(e.deltaY<0?1.1:.9)}
 svg.onpointerdown=e=>{if(e.target.closest('.edge,.node'))return;svg.setPointerCapture(e.pointerId);let x=e.clientX,y=e.clientY,a=px,b=py,k=svg.getScreenCTM().a;svg.onpointermove=t=>{px=a+(t.clientX-x)/k;py=b+(t.clientY-y)/k;transform()};svg.onlostpointercapture=()=>svg.onpointermove=null}
}
function scale(f){zoom=Math.min(5,Math.max(.35,zoom*f));transform()}

function issues(){
 return current.data.problems.map((x,i)=>'<div class="rule">'+B('待处理 · '+x.msg,'problem('+i+')','link')+'</div>').join('')
}
function inspect(){
 let n=net.nodes[focus],e=net.edges[rel],d=current.data
 $('info').innerHTML=issues()+(e?
 pill('关系依据','blue')+'<h2>'+esc(e.label)+'</h2>'+dl({起点:net.nodes[e.a].name,终点:net.nodes[e.b].name,依据:e.id,基数:e.card||'未限定',匹配:e.keys?.map(k=>k.join(' = ')).join('、')||'未提供匹配键',生效条件:e.conditions?.map(k=>k.join(' ')).join('、')||'无附加条件',模型:current.name})+smallNote('关系表明有依据的关联，不能直接判断因果。'):
 pill(current.data.types[n.t],'blue')+'<h2 style="margin-top:9px">'+esc(n.name)+'</h2>'+
 '<div class="box">'+(struct?'结构定义':(n.src?esc(n.src):'无来源记录'))+'<br><small>'+net.edges.filter(e=>e.a===focus).length+' 条直接出向关系</small></div><div class="flex">'+B('聚焦下一级','center(focus)','soft tiny')+B(fold.includes(focus)?'展开':'收起','toggleFold()','tiny')+(focus!==root?B('隐藏','picked=[focus];hidePicked()','tiny'):'')+'</div>'+
 dl(n.attrs)+sourcePrefs10(n)+'<details><summary>身份与来源依据</summary>'+dl({模型:current.name,身份:n.obj?.identity?.join(' + ')||'未提供身份属性',来源:n.src||'当前定义',版本:n.obj?("v"+n.obj.v+" · "+n.obj.id):current.id,引用模型:n.obj?all.filter(x=>x.r[9].nodes.some(t=>t.name===n.obj.name+" · v"+n.obj.v+" · "+n.obj.id)).map(x=>x.name).join("、"):current.name})+(n.obj&&!embed?B('维护业务对象','maintain()','link'):'')+'</details>'+
 (mark!=null&&paths[mark]?B('保存为业务取数链路','savePath(mark)','soft'):'')+
 (net.edges.some(e=>e.b===focus)?'<h3>上游关联</h3>'+net.edges.filter(e=>e.b===focus).map(e=>B(net.nodes[e.a].name,'center('+e.a+')','link')).join(''):''))
 if(n||e)$('info').insertAdjacentHTML('afterbegin',B('查看依据','graphEvidence()','soft tiny'))
}
function graphEvidence(){
 const e=net.edges[rel], nodes=e?[net.nodes[e.a],net.nodes[e.b]]:[net.nodes[focus]]
 const sources=nodes.map(n=>dl({对象:n.name,来源:n.obj?.id||'未提供',身份:n.obj?.identity?.join(' + ')||'未提供',对象版本:n.obj?'v'+n.obj.v+' · '+n.obj.id:'未提供',映射版本:n.obj?.mapping_version||'未提供'})).join('')
 const join=e?dl({关联:e.label,匹配:e.keys?.map(k=>k.join(' = ')).join('、')||'未提供',条件:e.conditions?.map(k=>k.join(' ')).join('、')||'无附加条件'}):''
 modal('查看依据',smallNote('当前仅查看模型定义。本次未取样，未执行 SQL。')+dl({业务模型:current.name,模型标识:current.id})+sources+join)
}
function smallNote(t){return '<p class="sub">'+esc(t)+'</p>'}
function maintain(){let obj=net.nodes[focus].obj;visitObject9(true,obj.id,()=>{inspect();toast('已返回 · 图谱仍引用 '+obj.name+' v'+obj.v)})}
function toggleFold(){fold=fold.includes(focus)?fold.filter(x=>x!==focus):fold.concat(focus);refresh()}
function savePath(i){
 let p=paths[i],d=current.data,steps=p.es.map(k=>{let edge=net.edges[k],id=edge.def,e=d.defs[id];return {index:id,from:d.types[e.a],label:e.label,to:d.types[e.b],a:e.a,b:e.b}})
 modal('保存为业务取数链路',pill('结构草稿 · 当前浏览器','blue')+'<div class="box">'+steps.map(x=>esc(x.from+'　'+x.label+' → '+x.to)).join('<br>')+'</div>'+smallNote('仅提取结构，保留原模型和指标绑定。正式使用前须回模型校验并人工发布。')+'<label>链路名称<input id="chainName" value="'+esc(steps[0].from+'至'+steps.at(-1).to)+'"></label><label>分支<select id="branch">'+opt(['仅所选分支','保留全部'].map(s=>[s,s]))+'</select></label><label>循环<select id="cycle">'+opt(['遇环阻断','已访问即停'].map(s=>[s,s]))+'</select></label>'+B('保存结构草稿','keep()','primary'))
 window.keep=()=>{let name=$('chainName').value.trim();if(!name)return $('chainName').focus()
 let record={name,steps,model:current.id,version:current.r?.[8],branch:$('branch').value,loop:$('cycle').value,at:now()}
 if(!ledger.chains.some(x=>JSON.stringify(x.steps)===JSON.stringify(steps)&&x.name===name))ledger.chains.push(record)
 save();closeSheet();paint();drafts()}
}
function drafts(){modal('链路草稿',smallNote('浏览器本地保存 · 未发布')+(ledger.chains.map((x,i)=>'<div class="rule"><b>'+esc(x.name)+'</b><p>'+esc(x.steps.map(y=>y.from+' · '+y.label+' · '+y.to).join(' / '))+'</p>'+smallNote(x.branch+' · '+x.loop+' · '+x.at)+(current.r?B('到业务模型核对','applyChain('+i+')','link'):'')+'</div>').join('')||'<div class="empty">在线路图中选择一路保存</div>'))}
function applyChain(i){
 let c=ledger.chains[i]
 if(embed){if(!parent.accept10)return;parent.accept10(c)}
 else {sessionStorage.setItem('kgDraft',JSON.stringify(c));location.href='/模型目录.html?chain=1#business'}
}
function save(){if(current.local)return;put(current.id,ledger)}
function log(t){ledger.logs.unshift([now(),t]);save()}
function problem(i){
 let x=current.data.problems[i];if(!x)return
 let id=current.id.slice(0,8)+'-'+x.i+'-'+i
 const edit=current.data.objs[x.i]?B('回业务对象维护','visitObject9(true,current.data.objs['+x.i+'].id,()=>toast("请核对发布版本"))','link'):''
 modal('问题处理',pill('待处理','amber')+'<h3>'+esc(x.msg)+'</h3>'+dl({问题编号:id,影响:current.name,检查项:'身份、映射或关系',当前依据:current.data.srcs.join('、')})+smallNote('保存草稿或执行结束后仍需复验。外部数据请在来源端处理。')+edit+B('重新读取与复验','recheck('+i+')','primary'))
}
async function recheck(i){
 const prev=current.data.problems[i]
 closeSheet()
 try {
   if(!await load()) return toast('未找到原发布版本，无法复验')
   toast(current.data.problems.some(p=>p.i===prev.i&&p.msg===prev.msg)?'原版本仍需处理，请检查新发布版本':'复验完成')
 } catch { toast('读取失败，无法复验') }
}
async function reloadStructure(){
 if(waiting)return
 waiting=true
 try{if(await load()){log('刷新模型结构');toast('结构已更新，未取样')}}
 catch(e){toast(e.message)}finally{waiting=false}
}
function manageTab(i){tab=i;paint()}
function semanticAssets(m){
 const d=m.data||prep(m.r),items=[]
 const add=(kind,name,detail,node)=>items.push({kind,name,detail,node})
 d.objs.forEach((o,i)=>{
  if(!o)return
  const label=o.name+' v'+o.v+' · '+o.id
  add('类',label,'身份 '+(o.identity.join(' + ')||'未指定')+' · 粒度 '+(o.grain||o.identity.join(' + ')||'未声明'),i)
  o.cols.forEach(f=>add('属性',f,label+' · '+(o.attr_scopes[f]||'通用'),i))
  add('约束',label,'唯一身份 '+(o.identity.join(' + ')||'未指定'),i)
 })
 d.defs.forEach(e=>{
  add('关系',e.label,d.types[e.a]+' → '+d.types[e.b]+' · '+e.card+' · '+(e.keys||[]).map(k=>k.join(' = ')).join('、'),e.a)
  add('约束',e.label+' · '+e.card,(e.conditions||[]).map(x=>x.join(' ')).join('、')||'无附加条件',e.a)
 })
 for(const [group,t,desc] of catalog.terms)add('术语',t,group+' · '+desc,d.defs.find(e=>e.label===t)?.a)
 for(const t of catalog.aliases||[]){
  if(t.pin.path_id===m.path_id&&t.pin.model_id===m.id)add('术语',t.name,'已确认 · v'+t.version+' · '+t.object+' → '+(t.target||'对象')+' · '+t.meaning,t.node)
 }
 for(const rule of catalog.rules)add('规则',rule.rule+' v'+rule.version,rule.expected+' · '+rule.source)
 const bindings=m.r[15].bindings||[]
 for(const x of bindings)add('指标',x.name+' v'+x.v,x.state||'待核对')
 for(const x of catalog.metrics)if(!bindings.some(b=>b.name===x.name&&b.v===x.v))add('指标',x.name+' v'+x.v,'目录已发布 · 当前模型未绑定')
 for(const x of m.impact||[])add('映射',x.origin+' → '+x.target,x.data+' · '+x.object+' · '+x.mapping+' · '+x.state,x.step)
 return items
}
function scene(){
 modal('按业务问题查找','<input id="semanticQ" type="search" placeholder="输入场景、对象、字段、关系或指标" style="width:100%" oninput="linkTerms(this.value)">'+
 smallNote('按发布定义匹配，点击候选项确认模型和节点。此处不执行查询。')+'<div id="semanticHits"></div>')
 linkTerms('');$('semanticQ').focus()
}
function linkTerms(text){
 const q=text.trim().toLowerCase()
 let results=[]
 models.forEach((m,i)=>{
  if(m.r[2]!==1)return
  const label=m.name+' · '+(m.r[15].scene||'默认场景')
  const hits=new Map()
  if(!q||label.toLowerCase().includes(q))hits.set(-1,['场景'])
  if(q)for(const x of semanticAssets(m)){
   if(x.node==null&&(x.kind!=='指标'||x.detail.includes('未绑定')))continue
   const word=x.name.toLowerCase()
   const parts=x.kind==='映射'?word.split(' → ')[0].split('.'): [word]
   if(!word.includes(q)&&!parts.some(w=>w.length>1&&q.includes(w)))continue
   const key=x.node??-1
   if(!hits.has(key))hits.set(key,[])
   hits.get(key).push(x.kind+' · '+x.name)
  }
  hits.forEach((v,n)=>results.push('<div class="rule">'+B(label+(n>=0?' / '+m.r[9].nodes[n].name:''),'jumpTo('+i+','+n+')','link')+smallNote(v.slice(0,5).join('、'))+'</div>'))
 })
 $('semanticHits').innerHTML=(results.length>1?pill('有多个候选，请确认版本和路径','amber'):'')+(results.join('')||smallNote('未找到匹配的发布定义。'))
}
function jumpTo(i,n){
 closeSheet();choose(i);location.hash='browse';if(n>=0)center(n)
}
function filterAssets(){
 const term=$('assetKey').value.toLowerCase().trim()
 const kind=$('assetKind').value
 const items=semanticAssets(current).filter(x=>(!kind||kind===x.kind)&&(x.name+' '+x.detail).toLowerCase().includes(term))
 $('assetList').innerHTML=items.map(x=>'<div class="rule">'+pill(x.kind,'blue')+' <b>'+esc(x.name)+'</b>'+smallNote(x.detail)+'</div>').join('')||smallNote('当前筛选范围没有资产')
}
function management(){
 const m=current,d=m.data,checks=m.checks||[]
 const stats=Object.entries(m.quality||{}).map(([k,v])=>'<div class="tile"><small>'+esc(k)+'</small><b>'+(v.percent==null?'—':v.percent+'%')+'</b><small>'+v.n+' / '+v.d+'</small></div>').join('')
 const top='<div class="stats"><div class="tile"><small>模型结构</small><b>'+d.types.length+' 个节点</b><small>'+d.defs.length+' 条关系</small></div>'+stats+'</div>'+
 '<div class="tabline line">'+seg(['结构校验','语义资产','版本与影响','查询步骤'],tab,'manageTab')+B('刷新结构','reloadStructure()','soft')+'</div>'
 let body=''
 if(tab===0){
  body=smallNote('仅检查结构和映射。身份唯一率、关系命中率和冲突率需临时取样，关闭后清除。')+issues()+
   checks.filter(c=>c.severity!=='提醒').map(c=>'<div class="rule">'+pill(c.severity,c.severity==='通过'?'blue':'amber')+' '+esc(c.node)+' · '+esc(c.actual)+smallNote(c.expected+' · '+c.rule+' v'+c.version+' '+c.advice)+'</div>').join('')+
   d.objs.map((o,i)=>o?'<div class="line item"><div>'+esc(m.r[9].nodes[i].name)+smallNote('业务身份 '+o.identity.join(' + '))+'</div>'+B('查看结构','jumpTo(idx(),'+i+')','link')+'</div>':'').join('')
 }else if(tab===1){
  body=(m.local?'':B('维护业务术语',"brainAssets('term')",'soft'))+'<div class="flex"><select id="assetKind" aria-label="资产类型" onchange="filterAssets()">'+opt([['','全部类型'],...['类','属性','关系','术语','约束','规则','指标','映射'].map(x=>[x,x])],'')+'</select><input id="assetKey" type="search" placeholder="按名称或源字段筛选" oninput="filterAssets()"></div><div id="assetList"></div>'
  queueMicrotask(()=>{if($('assetList'))filterAssets()})
 }else if(tab===2){
  body=dl({模型及图谱:m.name,版本标识:m.id,路径标识:m.path_id,来源:d.srcs.join('、')})+
   smallNote('按源字段查看依赖链。切换模型版本可核对历史引用，变更不会自动替换锁定版本。')+
   '<input type="search" placeholder="筛选表名、字段或属性" oninput="filterImpact(this.value)"><div id="impactList">'+
   (m.impact||[]).map(x=>'<div class="rule"><b>'+esc(x.origin+(x.field_now&&x.origin.split('.').at(-1)!==x.field_now?'（现为 '+x.field_now+'）':'')+' → '+x.data+' → '+x.object+' / '+x.target)+'</b>'+smallNote('源映射 '+(x.source_version??'未知')+' → '+x.mapping+' → '+x.business_mapping+' · '+x.state+' · 业务对象 '+x.business_state+' · '+m.name+' / 子计划 '+(x.step+1))+'</div>').join('')+'</div>'
 }else{
  body=smallNote('下列计划仅按结构预编译，尚未取数。实际回查键会改变计划编号，请在临时取样的「查看依据」中核对。')+
   ((m.tasks||[]).map(t=>'<div class="rule"><b>'+esc('子计划 '+(t.node+1)+' · '+t.name)+'</b>'+smallNote((t.parent==null?'':'依赖子计划 '+(t.parent+1)+' · ')+t.merge)+
    (t.preview?.duplicate_source_tables.length?smallNote('重复引用 '+t.preview.duplicate_source_tables.join('、')+'，请确认身份覆盖明细粒度，避免交叉匹配。'):'')+
    ((t.edge?.keys?.length||0)>4?smallNote('当前设置了 '+t.edge.keys.length+' 对匹配键。任一匹配字段为空，所在行将无法贯通。'):'')+
    (t.preview?dl({预编译:t.preview.plan_id+' · v'+t.preview.plan_version,策略:t.preview.strategy+' · '+(t.preview.strategy_status==='enabled'?'结构已编译':'执行条件未满足'),
      规模:t.preview.table_count+' 个表引用 · '+t.preview.join_count+' 次连接 · '+t.preview.field_count+' 个投影字段',
      估算行数:t.preview.estimated_rows??'缺少基数，无法估算',重复引用:t.preview.duplicate_source_tables.join('、')||'无',
      结构编号:t.preview.shape,受控引用:t.preview.reference?.id||'未绑定'}):'')+
    (t.edge?dl({关系:t.edge.label,基数:t.edge.card,匹配键:t.edge.keys.map(k=>k.join(' = ')).join('、'),生效条件:t.edge.conditions?.map(c=>c.join(' ')).join('、')||'无附加条件'}):'')+'</div>').join('')||smallNote('未形成可用路径，请检查结构。'))+B('临时取样','typeView(0)','primary')
 }
 return top+'<div class="panel">'+body+'</div>'+ (ledger.logs.length?'<details class="panel"><summary>本机操作记录</summary>'+ledger.logs.slice(0,12).map(([t,x])=>smallNote(t+' · '+x)).join('')+'</details>':'')
}
function filterImpact(q){
 for(const row of $('impactList').children)row.hidden=!row.textContent.toLowerCase().includes(q.trim().toLowerCase())
}
window.ready10=(q.has('knowledge')?loadKnowledge():load()).catch(e=>{$('app').textContent='图谱读取失败 · '+e.message})

function sourcePrefs10(n){
 if(!n.obj||struct)return ''
 let a=Object.keys(n.attrs).map(f=>[f,saved(attrKey(n.obj,f))]).filter(([f,p])=>p.pick)
 return a.length?'<details open><summary>来源偏好 · 本地预览</summary>'+dl(Object.fromEntries(a.map(([f,p])=>[f,p.display+' · '+p.scope+(p.calc?' · 已指定计算偏好':' · 仅查看')+(p.pick!==n.k?' · 不同来源未合并':'') ])))+'</details>':''
}
