const $=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k])), B=(s,a,c='')=>'<button class="'+c+'" onclick="'+esc(a)+'">'+esc(s)+'</button>',opt=(ar,val)=>ar.map(([v,t])=>'<option value="'+esc(v)+'" '+(v==val?'selected':'')+'>'+esc(t)+'</option>').join(''),seg=(ar,v,fn)=>'<div class="seg">'+ar.map((t,i)=>B(t,fn+'('+i+')',v===i?'on':'')).join('')+'</div>',pill=(s,c='')=>'<span class="pill '+c+'">'+esc(s)+'</span>',dl=o=>'<dl>'+Object.entries(o).map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v??'未知')+'</dd></div>').join('')+'</dl>'
function modal(t,s){$('sheet').innerHTML='<div class="sheet"><div class="line"><h2>'+esc(t)+'</h2>'+B('关闭','closeSheet()','tiny')+'</div>'+s+'</div>';if(!$('sheet').open)$('sheet').showModal()}
function closeSheet(){$('sheet').close()}
let timer;function toast(t){$('toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',3200)}
const embed=window!==top&&parent!==top,q=new URLSearchParams(location.search),saved=k=>JSON.parse(localStorage.getItem('kg10:'+k)||'{}'),put=(k,v)=>localStorage.setItem('kg10:'+k,JSON.stringify(v))
if(embed)document.body.classList.add('embedded')
const sample=[
 {id:'bom',name:'物料组成 · 三路追踪',types:['物料'],nodes:['成品 A','组件 X','组件 Y','组件 Z','原料 B'].map((name,i)=>({name,t:0,attrs:{物料编码:['A','X','Y','Z','B'][i]}})),edges:[[0,1],[0,2],[1,4],[1,3],[3,4],[2,4]].map(([a,b],i)=>({a,b,label:'使用',id:'用料行 '+(i+1)})),target:4},
 {id:'service',name:'设备维修 · 备件去向',types:['设备','维修工单','备件'],nodes:['空压机 D01','工单 W01','工单 W02','滤芯 P01'].map((name,i)=>({name,t:[0,1,1,2][i],attrs:{记录:name}})),edges:[[0,1],[0,2],[1,3],[2,3]].map(([a,b],i)=>({a,b,label:i<2?'产生':'领用',id:'维修明细 '+(i+1)})),target:3}
]
let catalog,all,models,current,net,ledger,view=0,struct=false,root=0,to='',focus=0,rel=-1,page=0,tab=0,hide=[],fold=[],picked=[],multi=false,mark=null,zoom=1,px=0,py=0,back=[],paths=[],visible=[],partial=false,wide=false,waiting=false,allRows=false
const manage=()=>location.hash==='#manage',idx=()=>models.findIndex(x=>x===current),now=()=>new Date().toLocaleString('zh-CN',{hour12:false}),clean=x=>x.split(' · v')[0],attrKey=(o,f)=>'pref:'+JSON.stringify([o.id,o.v,f])
function prep(r){
 let nodes=[],edges=[],problems=[],g=r[9],objs=[],srcs=new Set()
 const issue=(msg,i)=>{if(!problems.some(x=>x.msg===msg))problems.push({msg,i})}
 for(let [i,n] of g.nodes.entries()){
 let o=catalog.biz.find(x=>x.name+' · v'+x.v+' · '+x.id===n.name);objs.push(o)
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
 let seen=new Set()
 d.rows.forEach((row,j)=>{
 let vals=Object.fromEntries(maps.map(([f,t])=>[t,row[d.cols.indexOf(f)]]))
 let keys=o.identity.map(a=>vals[a])
 if(keys.some(v=>v==null||v===''||v==='—')){issue(o.name+' 存在空身份键',i);return}
 let id=JSON.stringify([o.id,k,...keys])
 if(seen.has(id)){issue(o.name+' 来源内身份重复，需确认粒度',i);return}seen.add(id)
 nodes.push({t:i,name:keys.join(' / '),attrs:vals,id,src:d.name+' v'+d.v+' · 快照第 '+(j+1)+' 条',obj:o,k})
 })
 }
 }
 for(let [i,e] of g.edges.entries()){
 if(e.mid||!e.keys?.length||!e.keys.every(([a,b])=>objs[e.a]?.cols.includes(a)&&objs[e.b]?.cols.includes(b))){issue(e.label+' · 待核对匹配键或中间对象',e.a);continue}
 let cs=e.conditions||[]
 if(cs.some(([s,op])=>!['等于','不等于'].includes(op)||!['起点.','终点.'].includes(s.slice(0,3)))){issue(e.label+' · 条件未支持',e.a);continue}
 let side=(n,p)=>cs.filter(([s])=>s.startsWith(p)).every(([s,op,val])=>{let v=n.attrs[s.slice(3)];if(v==null||v==='—'||v===''){issue(e.label+' · 条件属性缺少值',n.t);return false}return (String(v)===String(val))===(op==='等于')})
 let rows=new Map(),key=(n,z)=>{let v=e.keys.map(a=>n.attrs[a[z]]);return v.some(x=>x==null||x===''||x==='—')?null:JSON.stringify(v)}
 nodes.forEach((n,b)=>{if(n.t!==e.b||!side(n,'终点.'))return;let k=key(n,1);if(k!==null){if(!rows.has(k))rows.set(k,[]);rows.get(k).push(b)}})
 nodes.forEach((n,a)=>{if(n.t!==e.a||!side(n,'起点.'))return
 for(let b of rows.get(key(n,0))||[])edges.push({...e,a,b,def:i,id:'关系 '+(i+1)+' · '+n.name+' / '+nodes[b].name})})
 }
 return {nodes,edges,problems,objs,srcs:[...srcs],types:g.nodes.map(n=>clean(n.name)),defs:g.edges}
}
async function load(){
 let get=async path=>{let r=await fetch(path,{cache:'no-store'});if(!r.ok)throw Error('读取失败 '+r.status);return r.json()}
 let data;[catalog,data]=await Promise.all([get('/catalog9.json'),get('/api/models')])
 all=data.state.models.filter(r=>[1,3].includes(r[2])).map(r=>({id:r[15].id,name:r[0]+' v'+r[8]+(r[2]===3?' · 历史':''),r}))
 if(embed&&q.get('model')==='local'&&parent.structure10)all.unshift({id:'local',name:'当前模型 · 结构预览',r:parent.structure10,local:true})
 models=all.concat(sample)
 let ix=models.findIndex(x=>x.id===(current?.id||q.get('model')||(!embed&&all.length?sessionStorage.getItem('kgSelection'):'')))
 if(ix<0&&(q.has('model')||!all.length||current)){$('app').innerHTML='<h2>暂无对应的发布版本</h2>';return}
 choose(ix>=0?ix:0)
 if(q.has('lines')){view=1;struct=embed;reset()}
 return current.data.problems.length?'有待核对项':'已准备 '+current.data.nodes.length+' 个实例 · '+current.data.edges.length+' 条关系'
}
function choose(i){
 current=models[i];if(!embed)sessionStorage.setItem('kgSelection',current.id)
 ledger=current.local?{}:saved(current.id);ledger.logs??=[];ledger.chains??=[];ledger.resolved??=[]
 struct=!!current.local;tab=0;view=0;reset()
}
function reset(){
 let d=current.r?prep(current.r):structuredClone(current)
 if(!current.r){
 d.srcs=['独立演示快照 · '+(ledger.drop!=null?'v2':'v1')];d.problems=[]
 if(ledger.drop!=null)d.edges=d.edges.filter((e,i)=>i!==ledger.drop)
 d.defs=d.edges.map(e=>({...e,a:d.nodes[e.a].t,b:d.nodes[e.b].t})).filter((x,i,a)=>i===a.findIndex(y=>x.a===y.a&&x.b===y.b&&x.label===y.label))
 d.edges.forEach(e=>e.def=d.defs.findIndex(y=>y.a===d.nodes[e.a].t&&y.b===d.nodes[e.b].t&&y.label===e.label))
 }
 if(ledger.incident)d.problems.push({msg:'演练 · 来源同步失败，等待复验',i:-1,demo:true})
 current.data=d
 net=struct?{nodes:d.types.map((name,t)=>({name,t,obj:d.objs?.[t],attrs:{业务角色:current.r?.[9].nodes[t].type||name,身份属性:d.objs?.[t]?.identity?.join('、')||'见定义'}})),edges:d.defs.map((e,i)=>({...e,id:'定义 '+(i+1),def:i}))}:d
 root=Math.max(0,net.nodes.findIndex((_,i)=>net.edges.some(e=>e.a===i)));focus=root;rel=-1;to=!struct&&current.target!=null?'n'+current.target:''
 mark=null;hide=[];fold=[];picked=[];back=[];page=0;allRows=false;multi=false;zoom=1;px=py=0;paint()
}
function heading(){
 let d=current.data
 return '<div class="title"><div class="flex"><h1>'+(manage()?'图谱管理':'图谱浏览')+'</h1>'+pill(current.local?'未发布 · 仅结构':current.r?'本站发布快照':'独立演示','blue')+pill(d.problems.length?'部分需核对':d.nodes.length?'已准备':'暂无记录',d.problems.length?'amber':'')+'</div><div class="flex">'+B(manage()?'浏览图谱':'管理图谱',"location.hash=manage()?'browse':'manage'",'soft')+'</div></div>'+
 '<div class="panel filters flex"><label>业务模型<select id="model" onchange="choose(+this.value)"><optgroup label="本站模型">'+opt(all.map((x,i)=>[i,x.name]),idx())+'</optgroup><optgroup label="独立演示">'+opt(sample.map((x,i)=>[all.length+i,x.name]),idx())+'</optgroup></select></label>'+
 (manage()?'':seg([current.r?'实际数据':'演示实例','业务结构'],+struct,'typeView'))+
 '<span class="right sub">'+(current.r?'锁定版本 · '+esc(current.r[15].scene||'默认场景'):'演示数据 · 不写入模型库')+'</span>'+B('按业务问题查找','scene()','link')+'</div>'
}
function scene(){modal('选择业务场景',all.filter(x=>x.r[2]===1).map(x=>'<div class="rule">'+B((x.r[15].scene||'默认场景')+' · '+x.name,'closeSheet();choose('+models.indexOf(x)+');location.hash="browse"','link')+'</div>').join('')||'暂无已发布场景')}
function typeView(i){if(current.local&&!i)return toast('草稿只能查看结构');struct=!!i;reset()}
function paint(){document.title=(manage()?'图谱管理':'图谱浏览')+' · 联合原型';$('app').innerHTML=heading()+(manage()?management():browse());if(!manage())draw()}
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
 '<div class="stage" id="stage"></div><div class="line foot"><span>'+(partial?'已找到 '+paths.length+' 条 · 已达到探索限制':paths.length+' 条路线')+' · '+new Set(paths.map(p=>p.ns.at(-1))).size+' 个终点</span><div class="flex">'+(back.length?B('返回上个中心','restore()','link'):'')+B(multi?'结束多选':'多选','multi=!multi;picked=[];paint()','link')+(picked.length?B('隐藏所选','hidePicked()','link'):'')+(hide.length||fold.length?B('恢复显示','hide=[];fold=[];refresh()','link'):'')+B('全部记录','allRows=true;page=0;switchView(2)','link')+'</div></div></div><div id="info" class="side"></div></div>'
}
function search(el){let list=Array.from($('start').options).filter(x=>{x.hidden=!x.text.toLowerCase().includes(el.value.trim().toLowerCase());return !x.hidden});$('start').selectedIndex=list[0]?.index??-1}
function goFirst(){if($('start').selectedIndex>=0)center(+$('start').value);else toast('当前模型中没有匹配项')}
function switchView(i){view=i;page=0;if(i!==2)allRows=false;paint()}
function refresh(){mark=null;focus=root;rel=-1;page=0;zoom=1;px=py=0;allRows=false;paint()}
function center(i){back.push({root,to,zoom,px,py});root=i;to='';fold=fold.filter(x=>x!==i);view=0;refresh()}
function restore(){let s=back.pop();root=focus=s.root;to=s.to;zoom=s.zoom;px=s.px;py=s.py;view=0;rel=-1;mark=null;allRows=false;paint()}
function hidePicked(){hide=[...new Set(hide.concat(picked.filter(i=>i!==root)))];picked=[];multi=false;refresh()}
function fullscreen(){wide=document.body.classList.toggle('expanded');paint()}
function selectNode(i){if(multi){picked=picked.includes(i)?picked.filter(j=>j!==i):picked.concat(i);paint();return}focus=i;rel=-1;draw()}
function selectEdge(i){rel=i;draw()}
function route(i){mark=i;focus=paths[i].ns.at(-1);rel=-1;switchView(0)}
function draw(){
 let s=$('stage'),n=net.nodes
 if(!n.length){s.innerHTML='<div class="empty">当前范围尚无可展示实例<br>'+B('查看准备详情','location.hash="manage"','soft')+'</div>';$('info').innerHTML='切换到业务结构查看定义';return}
 let ps=paths.slice(page*12,page*12+12)
 let pager=k=>k>12?'<div class="line foot">'+(page?B('上一页','page--;draw()'):'')+' 第 '+(page+1)+' / '+Math.ceil(k/12)+' 页 '+((page+1)*12<k?B('下一页','page++;draw()'):'')+'</div>':''
 if(!view)graph(s)
 if(view===1)s.innerHTML='<div class="routes">'+(ps.map((p,j)=>{let i=j+page*12;return '<div class="trip" style="--ink:'+['#1d61dc','#078e80','#8154cd'][i%3]+'"><div class="line"><b style="color:var(--ink)">线路 '+(i+1)+' · '+p.es.length+' 段</b><div class="flex">'+B('网图定位','route('+i+')','link')+B('保存为业务取数链路','savePath('+i+')','soft tiny')+'</div></div><div class="stops">'+p.ns.map((a,j)=>(j?'<button class="track" onclick="selectEdge('+p.es[j-1]+')">'+esc(net.edges[p.es[j-1]].label)+'</button>':'')+B(n[a].name,'selectNode('+a+')','stop '+(focus===a||picked.includes(a)?'hot':''))).join('')+'</div></div>'}).join('')||'<div class="empty">当前可见范围未找到线路</div>')+'</div>'+pager(paths.length)
 if(view===2){
 let ids=n.map((_,i)=>i).filter(i=>!hide.includes(i))
 let rows=allRows?ids.slice(page*12,page*12+12).map(i=>[i]):ps.map(p=>p.ns)
 s.innerHTML='<div class="tools">'+B(allRows?'查看当前路线':'查看全部记录','allRows=!allRows;page=0;draw()','link')+'</div><table><tr><th>'+(allRows?'类型':'路线')+'</th><th>对象</th><th>操作</th></tr>'+rows.map((a,j)=>'<tr><td>'+esc(allRows?current.data.types[n[a[0]].t]:j+1+page*12)+'</td><td>'+a.map(i=>B(n[i].name,'selectNode('+i+')','link')).join(' › ')+'</td><td>'+(allRows?B('聚焦','center('+a[0]+')','tiny'):B('定位','route('+(j+page*12)+')','tiny'))+'</td></tr>').join('')+'</table>'+pager(allRows?ids.length:paths.length)
 }
 inspect()
}
function graph(s){
 let levels=new Map([[root,0]]),chosen=paths[mark],subset=paths.slice(0,24)
 if(chosen&&!subset.includes(chosen))subset.unshift(chosen)
 for(let p of subset)p.ns.forEach((a,j)=>levels.set(a,Math.max(j,levels.get(a)||0)))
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
 return '<g class="node" transform="translate('+x+' '+y+')" onclick="selectNode('+i+')"><title>'+esc(n.name)+'</title><rect x="-75" y="-33" width="150" height="66" rx="14" fill="'+(hi?c+'11':'white')+'" stroke="'+c+'" stroke-width="'+(hi?2.8:1.1)+'"/><text y="-8" text-anchor="middle" font-size="12" fill="'+c+'">'+esc((struct?'业务对象':current.data.types[n.t]).slice(0,11))+'</text><text y="15" text-anchor="middle" font-weight="bold" font-size="16" fill="#1b3559">'+esc(n.name.length>10?n.name.slice(0,9)+'…':n.name)+'</text></g>'}).join('')+'</g></svg><div class="float">'+B('−','scale(.8)')+'<small id="percent"></small>'+B('＋','scale(1.25)')+B('适应','zoom=1;px=py=0;transform()')+'</div>'+(paths.length>24?'<small>网图预览部分线路，完整已找到清单见线路图</small>':'')
 let svg=s.querySelector('svg')
 function transform(){ $('world').setAttribute('transform','translate('+(px+W/2)+' '+(py+H/2)+') scale('+zoom+') translate('+(-W/2)+' '+(-H/2)+')');$('percent').textContent=Math.round(zoom*100)+'%'}
 window.transform=transform;transform()
 svg.onwheel=e=>{e.preventDefault();scale(e.deltaY<0?1.1:.9)}
 svg.onpointerdown=e=>{if(e.target.closest('.edge,.node'))return;svg.setPointerCapture(e.pointerId);let x=e.clientX,y=e.clientY,a=px,b=py,k=svg.getScreenCTM().a;svg.onpointermove=t=>{px=a+(t.clientX-x)/k;py=b+(t.clientY-y)/k;transform()};svg.onlostpointercapture=()=>svg.onpointermove=null}
}
function scale(f){zoom=Math.min(5,Math.max(.35,zoom*f));transform()}

function issues(){return current.data.problems.map((x,i)=>B('待处理 · '+x.msg,'problem('+i+')','link')).join('')}
function inspect(){
 let n=net.nodes[focus],e=net.edges[rel],d=current.data
 $('info').innerHTML=issues()+(e?
 pill('关系依据','blue')+'<h2>'+esc(e.label)+'</h2>'+dl({起点:net.nodes[e.a].name,终点:net.nodes[e.b].name,依据:e.id,基数:e.card||'未限定',匹配:e.keys?.map(k=>k.join(' = ')).join('、')||'演示关系记录',生效条件:e.conditions?.map(k=>k.join(' ')).join('、')||'无附加条件',模型:current.name})+smallNote('关系表明有依据的关联，不能直接判断因果。'):
 pill(current.data.types[n.t],'blue')+'<h2 style="margin-top:9px">'+esc(n.name)+'</h2>'+
 '<div class="box">'+(struct?'结构定义':(n.src?esc(n.src):'独立演示记录'))+'<br><small>'+net.edges.filter(e=>e.a===focus).length+' 条直接出向关系</small></div><div class="flex">'+B('聚焦下一级','center(focus)','soft tiny')+B(fold.includes(focus)?'展开':'收起','toggleFold()','tiny')+(focus!==root?B('隐藏','picked=[focus];hidePicked()','tiny'):'')+'</div>'+
 dl(n.attrs)+sourcePrefs10(n)+'<details><summary>身份与来源依据</summary>'+dl({模型:current.name,身份:n.obj?.identity?.join(' + ')||n.name,来源:n.src||'当前定义',版本:n.obj?("v"+n.obj.v+" · "+n.obj.id):current.id,引用模型:n.obj?all.filter(x=>x.r[9].nodes.some(t=>t.name===n.obj.name+" · v"+n.obj.v+" · "+n.obj.id)).map(x=>x.name).join("、"):current.name})+(n.obj&&!embed?B('维护业务对象','maintain()','link'):'')+'</details>'+
 (mark!=null&&paths[mark]?B('保存为业务取数链路','savePath(mark)','soft'):'')+
 (net.edges.some(e=>e.b===focus)?'<h3>上游关联</h3>'+net.edges.filter(e=>e.b===focus).map(e=>B(net.nodes[e.a].name,'center('+e.a+')','link')).join(''):''))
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
 let id=current.id.slice(0,8)+'-'+(x.demo?'SYNC':x.i+'-'+i)
 modal('问题处理',pill(ledger.pending?'待复验':'待处理','amber')+'<h3>'+esc(x.msg)+'</h3>'+dl({问题编号:id,影响:current.name,检查项:x.demo?'同步状态演练':'身份、映射或关系',当前依据:current.data.srcs.join('、')})+smallNote('保存草稿或执行结束后仍需复验。外部数据请在来源端处理。')+
 (x.demo?B(ledger.pending?'按原检查项复验':'模拟局部恢复','recover()','primary'):(current.data.objs[x.i]?B('回业务对象维护','visitObject9(true,current.data.objs['+x.i+'].id,()=>toast("请核对发布版本"))','link'):'')+B('重新读取与复验','recheck('+i+')','primary')))
}
function recover(){if(!ledger.pending){ledger.pending=true;log('模拟恢复已完成 · 等待复验');problem(current.data.problems.findIndex(x=>x.demo));return}
 ledger.incident=ledger.pending=false;log('同步演练复验通过 · 已关闭');closeSheet();reset();toast('演练问题已关闭')}
async function recheck(i){let prev=current.data.problems[i];closeSheet();await load();toast(current.data.problems.some(p=>p.msg===prev.msg)?'原版本仍需处理，请检查新发布版本':'复验完成')}
function action(label){
 if(waiting)return
 if(label==='全量重建'&&!confirm('重新读取 '+current.name+' 的全部锁定快照，涉及 '+current.data.nodes.length+' 个节点。只更新当前原型视图，继续？'))return
 waiting=true;paint();setTimeout(async()=>{try{await load();log(label+' · 已重新读取锁定快照')}catch{toast('读取失败，保留上次快照')}finally{waiting=false;paint()}},350)
}
function drill(){ledger.incident=true;log('模拟同步失败 · 只影响演练状态');tab=1;reset()}
function versionDrop(i){ledger.drop=i;log(i===null?'回看初始快照':'演练停用 · '+sample[0].edges[i].id);reset()}
function manageTab(i){tab=i;paint()}
function management(){
 let d=current.data,p=d.problems,logs=ledger.logs,st=p.length?'已核实范围':'当前快照'
 let tile=(t,v,n,a)=>'<button class="tile" onclick="'+a+'"><small>'+t+'</small><b>'+v+'</b><small>'+n+'</small></button>'
 let top='<div class="stats">'+tile('已准备对象实例',d.nodes.length,st,'location.hash=\'browse\'')+tile('关系实例',d.edges.length,'按记录计算','location.hash=\'browse\'')+tile('数据截止','待核对','来源未提供统一截止时间','manageTab(2)')+tile('待处理',p.length,'按问题去重','manageTab(1)')+'</div><div class="tabline line">'+seg(['构建与更新','问题处理','版本与追溯'],tab,'manageTab')+'<small>最近操作　'+esc(logs[0]?.[0]||'本次首次读取')+'</small></div>'
 let body=tab===0?'<div class="line"><h2>准备详情</h2><div class="flex">'+B('全量重建',"action('全量重建')")+B(waiting?'读取中…':'刷新快照',"action('刷新快照')",'primary')+'</div></div><p class="sub">原型按发布版本在浏览器读取并匹配。后台增量任务、按需加载和缓存策略尚未接通。</p>'+issues()+
 d.types.map((t,i)=>'<div class="line item"><div><b>'+esc(t)+'</b><br><small>'+esc(d.objs?.[i]?.identity?.join(' + ')||'演示身份')+'</small></div><div class="flex">'+pill(d.nodes.filter(n=>n.t===i).length+' 个实例','blue')+B('查看','location.hash="browse";typeView(0);center('+Math.max(0,d.nodes.findIndex(n=>n.t===i))+')','link')+'</div></div>').join('')+
 '<div class="flex rule">'+B('增量更新演练','delta10()','soft')+B('多来源属性演练','identity10()','soft')+'</div><details><summary>高级设置与依赖依据</summary>'+smallNote('策略演示，仅保存偏好。实际读取仍为锁定快照。')+d.types.map((t,i)=>'<div class="line rule">'+esc(t)+'<select onchange="preference('+i+',this.value)">'+opt(['自动推荐','预先准备','按需读取'].map(t=>[t,t]),ledger.prefs?.[i])+'</select></div>').join('')+dl({来源:d.srcs.join('、'),模型:current.name,缓存:'未接入',建议:'身份和关系键先准备，低频明细按需读取'})+'</details>':
 tab===1?'<div class="line"><h2>问题处理</h2>'+(ledger.incident?'':B('演练同步失败','drill()','soft'))+'</div>'+(p.length?p.map((x,i)=>'<div class="line item"><div>'+esc(x.msg)+'<br><small>'+esc(current.name)+'</small></div>'+B('处理与复验','problem('+i+')','soft')+'</div>').join(''):'<div class="empty">目前没有待处理问题</div>')+smallNote('同步失败演练只改变本浏览器的演示状态。'):
 '<div class="line"><h2>版本与追溯</h2>'+B('补录回算演练','history10()','soft')+'</div>'+dl({模型:current.name,版本标识:current.id,取数链路:current.r?.[15].path||'演示路线',来源:d.srcs.join('、'),关联指标:current.r?.[15].bindings.map(x=>x.name+' v'+x.v).join('、')||'无'})+(current.id==='bom'?'<h3>关系版本演练</h3><div class="flex">'+B('回看初始三路','versionDrop(null)')+B('停用 X → B','versionDrop(2)')+B('停用 Z → B','versionDrop(4)')+'</div>'+smallNote('每次从初始版本独立推演，点浏览图谱查看。'): '')+smallNote('切换顶部模型版本查看历史。按原依据重演、最新回算待后台接通，不触发业务执行。')
 return top+'<div class="panel">'+body+'</div><div class="panel" style="margin-top:16px"><h2>操作记录</h2>'+(logs.slice(0,12).map(([t,x])=>'<div class="line rule"><span>'+esc(x)+'</span><small>'+esc(t)+'</small></div>').join('')||smallNote('暂无本地操作记录'))+'</div>'
}
function preference(i,v){ledger.prefs??={};ledger.prefs[i]=v;log(current.data.types[i]+' · '+v)}
window.ready10=load().catch(e=>{$('app').textContent='图谱读取失败 · '+e.message})

function sourcePrefs10(n){
 if(!n.obj||struct)return ''
 let a=Object.keys(n.attrs).map(f=>[f,saved(attrKey(n.obj,f))]).filter(([f,p])=>p.pick)
 return a.length?'<details open><summary>来源偏好 · 本地预览</summary>'+dl(Object.fromEntries(a.map(([f,p])=>[f,p.display+' · '+p.scope+(p.calc?' · 已指定计算偏好':' · 仅查看')+(p.pick!==n.k?' · 不同来源未合并':'') ])))+'</details>':''
}
function history10(mode=0){
 let rows=[{id:'A',due:3,received:3},{id:'B',due:4,received:2},{id:'C',due:5,received:1}]
 let basis=mode===2?rows.concat({id:'B',due:4,received:2}):rows
 let sums=new Map()
 for(let x of basis)sums.set(x.id,(sums.get(x.id)||0)+x.received)
 let n=rows.filter(x=>sums.get(x.id)>=x.due).length
 if(mode===2&&!ledger.replay){ledger.replay=n;log('独立演练 · 最新回算另存 '+n+'/3')}
 modal('补录回算 · 独立演示',seg(['查看原结果','按原依据重演','最新数据回算'],mode,'history10')+'<h2>'+['原结果 1 / 3','原快照重演 '+n+' / 3','最新回算 '+n+' / 3'][mode]+'</h2>'+dl(Object.fromEntries(rows.map(x=>[x.id+' · 已收 / 应收',sums.get(x.id)+' / '+x.due])))+smallNote('B 补录 2 件。最新回算单独记录，原结果不变。不触发业务执行。'))
}

function delta10(action){
 const a=ledger.sync10??={events:[],rows:{R1:['计划 A',60],R2:['归属待核对',40]}}
 let note=''
 const ops=[['新增','R3',['计划 B',10]],['变更归属','R2',['计划 A',40]],['撤销','R1',null],['迟到补录','R4',['计划 B',15]]]
 if(action===5){delete ledger.sync10;save();return delta10()}
 if(action===4)action=a.events.at(-1)?.index??0
 if(action!=null){
 let [title,id,row]=ops[action],old=a.rows[id]
 if(a.events.some(e=>e.index===action))note='批次已处理，未重复入账'
 else{
 if(row)a.rows[id]=row;else delete a.rows[id]
 note=title+' · '+id+' · '+(old?.[0]||'无')+' → '+(row?.[0]||'已撤销')
 a.events.push({index:action,note});log('增量演练 · '+note)
 }}
 let qty=k=>Object.values(a.rows).reduce((n,[g,v])=>g===k?n+v:n,0)
 let v=qty('计划 A'),missing=qty('归属待核对')
 modal('增量更新 · 独立演练',smallNote('计划 A 应收 100 件。仅在当前浏览器模拟更新，不影响本站发布记录。')+dl({'计划 A 已确认':v+' 件','计划 B 已确认':qty('计划 B')+' 件',待核对:missing+' 件',是否已收:v?'已有收货':missing?'未知':'未收货',是否收齐:v>=100?'已收齐':missing?'未知 · 仍有未归属记录':'未收齐'})+'<div class="flex">'+ops.map(([t],i)=>B(t,'delta10('+i+')')).join('')+B('重复上一批','delta10(4)')+B('重置演练','delta10(5)','link')+'</div>'+smallNote(note)+a.events.map(e=>'<div class="rule">'+esc(e.note)+'</div>').join(''))
}
function identity10(){
 let data=[['ERP','1000','A1','标准件'],['PLM','1000','A1','精密件'],['ERP','2000','A1','备用件']]
 let pref=ledger.idPref||{},id=JSON.stringify(data[0].slice(1,3)),same=data.filter(x=>JSON.stringify(x.slice(1,3))===id)
 modal('跨源属性 · 独立演练',smallNote('本例已确认工厂与物料编码共同标识物料。相同编码在不同工厂分别保留。')+data.map(x=>'<div class="rule">'+x.join('　')+'</div>').join('')+'<h3>1000 / A1 · 物料名称</h3><label>查看时优先显示<select onchange="ledger.idPref={pick:this.value};save();identity10()">'+opt([['','同时查看'],...same.map(x=>[x[0],x[0]])],pref.pick||'')+'</select></label><label><input type="checkbox" '+(!pref.pick?'disabled':'')+(pref.calc?' checked':'')+' onchange="ledger.idPref.calc=this.checked;save();identity10()"> 同时用于计算</label>'+dl({查看:same.filter(x=>!pref.pick||x[0]===pref.pick).map(x=>x[3]).join('、'),计算依据:pref.calc?pref.pick+' · '+same.find(x=>x[0]===pref.pick)[3]:'来源值冲突，需确认计算依据'}))
}

