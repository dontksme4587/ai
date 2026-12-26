const $=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k])), B=(s,a,c='')=>'<button class="'+c+'" onclick="'+esc(a)+'">'+esc(s)+'</button>',opt=(ar,val)=>ar.map(([v,t])=>'<option value="'+esc(v)+'" '+(v==val?'selected':'')+'>'+esc(t)+'</option>').join(''),seg=(ar,v,fn)=>'<div class="seg">'+ar.map((t,i)=>B(t,fn+'('+i+')',v===i?'on':'')).join('')+'</div>',pill=(s,c='')=>'<span class="pill '+c+'">'+esc(s)+'</span>',dl=o=>'<dl>'+Object.entries(o).map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v??'未知')+'</dd></div>').join('')+'</dl>'
function modal(t,s){$('sheet').innerHTML='<div class="sheet"><div class="line"><h2>'+esc(t)+'</h2>'+B('关闭','closeSheet()','tiny')+'</div>'+s+'</div>';if(!$('sheet').open)$('sheet').showModal()}
function closeSheet(){$('sheet').close()}
let timer;function toast(t){$('toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',3200)}
const embed=window!==top&&parent!==top,q=new URLSearchParams(location.search),saved=k=>JSON.parse(localStorage.getItem('kg10:'+k)||'{}'),put=(k,v)=>localStorage.setItem('kg10:'+k,JSON.stringify(v))
if(embed)document.body.classList.add('embedded')
const sample=[
 {id:'bom',name:'物料组成 · ZERO 18 BOM',types:['物料'],nodes:['ZERO 18 整机','主板组件','内存组件','SSD 固态盘','电源组件'].map((name,i)=>({name,t:0,attrs:{物料编码:['10000003','M-CPU','M-RAM','M-SSD','M-PWR'][i]}})),edges:[[0,1],[0,2],[1,4],[1,3],[3,4],[2,4]].map(([a,b],i)=>({a,b,label:'使用',id:'用料行 '+(i+1)})),target:4},
 {id:'service',name:'备料计划 · 物料占用',types:['备料计划','成品物料','关键物料'],nodes:['双十一备料计划','ZERO 18 (10000003)','ZERO Air 15 (10000005)','长周期关键物料'].map((name,i)=>({name,t:[0,1,1,2][i],attrs:{记录:name}})),edges:[[0,1],[0,2],[1,3],[2,3]].map(([a,b],i)=>({a,b,label:i<2?'关联':'占用',id:'备料明细 '+(i+1)})),target:3}
]
let catalog,all,models,current,net,ledger,view=0,struct=false,root=0,to='',focus=0,rel=-1,page=0,tab=0,hide=[],fold=[],picked=[],multi=false,mark=null,zoom=1,px=0,py=0,back=[],paths=[],visible=[],partial=false,wide=false,waiting=false,allRows=false,panoMode=false,solo=false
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
 window.__kgv3Boot=true;
 choose(ix>=0?ix:0);
 window.__kgv3Boot=false;
 if(q.has('lines')){view=1;struct=embed;reset()}
 return current.data.problems.length?'有待核对项':'已准备 '+current.data.nodes.length+' 个实例 · '+current.data.edges.length+' 条关系'
}
function choose(i){
 current=models[i];if(!embed)sessionStorage.setItem('kgSelection',current.id)
 ledger=current.local?{}:saved(current.id);ledger.logs??=[];ledger.chains??=[];ledger.resolved??=[]
 struct=!!current.local;tab=0;view=0;solo=false;reset()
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
 panoMode=!!(struct&&current.r&&current.r[15]&&current.r[15].id==='b-seed-bm-panorama')
 root=Math.max(0,net.nodes.findIndex((_,i)=>net.edges.some(e=>e.a===i)));focus=root;rel=-1;to=!struct&&current.target!=null?'n'+current.target:''
 mark=null;hide=[];fold=[];picked=[];back=[];page=0;allRows=false;multi=false;zoom=1;px=py=0;paint()
}
function heading(){
 let d=current.data
 return '<div class="title"><div class="flex"><h1>'+(manage()?'图谱管理':'图谱浏览')+'</h1>'+pill(current.local?'未发布 · 仅结构':current.r?'本站发布快照':'独立演示','blue')+pill(d.problems.length?'部分需核对':d.nodes.length?'已准备':'暂无记录',d.problems.length?'amber':'')+'</div><div class="flex">'+B('策略回溯','strategyTrace("")','soft')+B(manage()?'浏览图谱':'管理图谱',"location.hash=manage()?'browse':'manage'",'soft')+'</div></div>'+
 presetBar()+'<div class="panel filters flex"><label>业务模型<select id="model" onchange="choose(+this.value)"><optgroup label="本站模型">'+opt(all.map((x,i)=>[i,x.name]),idx())+'</optgroup><optgroup label="独立演示">'+opt(sample.map((x,i)=>[all.length+i,x.name]),idx())+'</optgroup></select></label>'+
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
 let queue=[{ns:[root],es:[]}],max=to?8:struct?8:1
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
 if(panoMode){paths=[{ns:net.nodes.map((_,i)=>i),es:net.edges.map((_,i)=>i)}];mark=0}
 if(solo&&paths.length>1){paths=paths.slice(mark,mark+1);mark=0}
 let levels=new Map([[root,0]]),chosen=paths[mark],subset=paths.slice(0,24)
 if(chosen&&!subset.includes(chosen))subset.unshift(chosen)
 for(let p of subset)p.ns.forEach((a,j)=>levels.set(a,Math.max(j,levels.get(a)||0)))
 let groups=[],pos={},cols=['#245fda','#087e76','#8252bd','#a36616']
 levels.forEach((k,i)=>(groups[k]??=[]).push(i))
 let W=Math.max(760,groups.length*248),H=Math.max(390,Math.max(...groups.map(g=>g?.length||0))*105+80)
 groups.forEach((g,k)=>g.forEach((i,j)=>pos[i]=[groups.length===1?W/2:107+k*(W-214)/(groups.length-1),H/2+(j-(g.length-1)/2)*105]))
 if(panoMode){W=1170;H=500;let _P={0:[90,110],1:[300,110],2:[520,110],3:[610,260],4:[850,100],8:[850,260],5:[850,420],9:[1080,260],6:[90,400],7:[300,400]};net.nodes.forEach((nd,i)=>{pos[i]=_P[nd.t]||[110,110]})}
 let edges=[...new Set(subset.flatMap(p=>p.es))]
 s.innerHTML='<svg viewBox="0 0 '+W+' '+H+'"><defs><marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5.6" markerHeight="5.6" markerUnits="userSpaceOnUse" orient="auto"><path fill="#91acd2" d="M0 0L10 5L0 10Z"/></marker></defs><g id="world">'+edges.map(i=>{
 let e=net.edges[i],[x,y]=pos[e.a],[u,v]=pos[e.b],a=x+75,b=u-75,m=(a+b)/2,h=(y+v)/2,d='M'+a+' '+y+' C'+m+' '+y+' '+m+' '+v+' '+b+' '+v
 if(!panoMode&&groups.length>2&&u-x>1.4*(W-214)/(groups.length-1)){let sign=y<v?-1:1;h=sign>0?H-44:44;d='M'+x+' '+(y+sign*33)+' Q'+x+' '+h+' '+(x+75)+' '+h+' L'+(u-75)+' '+h+' Q'+u+' '+h+' '+u+' '+(v+sign*33)}
 if(x===u){h=y-99;d='M'+(x-48)+' '+(y-33)+' C'+(x-74)+' '+(y-118)+' '+(x+74)+' '+(y-118)+' '+(x+48)+' '+(y-33)}
 let hi=rel===i||chosen?.es.includes(i)
 return '<g class="edge" onclick="selectEdge('+i+')"><path d="'+d+'" fill="none" stroke="transparent" stroke-width="18"/><path d="'+d+'" marker-end="url(#arrow)" fill="none" stroke="'+(hi?'#1d60db':'#91acd2')+'" stroke-width="'+(hi?1.8:1.35)+'"/><text x="'+m+'" y="'+(h-8)+'" text-anchor="middle" font-size="13" fill="#49658d" stroke="#f8fbff" stroke-width="5" paint-order="stroke">'+esc(e.label)+'</text></g>'}).join('')+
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
 dl(n.attrs)+sourcePrefs10(n)+inspectExtras(n)+'<details><summary>身份与来源依据</summary>'+dl({模型:current.name,身份:n.obj?.identity?.join(' + ')||n.name,来源:n.src||'当前定义',版本:n.obj?("v"+n.obj.v+" · "+n.obj.id):current.id,引用模型:n.obj?all.filter(x=>x.r[9].nodes.some(t=>t.name===n.obj.name+" · v"+n.obj.v+" · "+n.obj.id)).map(x=>x.name).join("、"):current.name})+(n.obj&&!embed?B('维护业务对象','maintain()','link'):'')+'</details>'+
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
 else {sessionStorage.setItem('kgDraft',JSON.stringify(c));location.href='./模型目录.html?chain=1#business'}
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



/* supplement-patch v1：预置视图 / 指标绑定 / 策略关联与回溯 */
const PRESET10=[['b-seed-bm-panorama','业务全景图'],['b-seed-bm-promo','双十一备料路径'],['b-seed-bm-trial','试产计划路径']]
function presetBar(){return '<div class="panel filters flex"><b>预置视图</b><div class="seg">'+PRESET10.map(([id,t],i)=>B(t,'preset('+i+')',current&&current.r&&current.r[15].id===id?'on':'')).join('')+'</div><span class="right sub">演示数据 · 合成样本 · 复用现有图谱画布（网状/路线/明细）</span></div>'}
function preset(i){let id=PRESET10[i][0],ix=models.findIndex(x=>x.id===id);if(ix<0){toast('未找到预置模型 '+id);return}if(manage())location.hash='';current=models[ix];if(!embed)sessionStorage.setItem('kgSelection',current.id);ledger=saved(current.id);ledger.logs??=[];ledger.chains??=[];ledger.resolved??=[];tab=0;view=0;struct=i===0;solo=i===2;reset();if(i===1||i===2){let ti=current.data.types.indexOf('策略条目');if(ti>=0){to='t'+ti;refresh()}}toast(PRESET10[i][1]+' · 演示数据（合成样本）')}
function strategyRows(){let d=catalog.data.find(x=>x.id==='do-d4cb835a');return d?d.rows.map(r=>Object.fromEntries(d.cols.map((c,i)=>[c,r[i]]))):[]}
function strategiesForNode(n){let rs=strategyRows(),a=n.attrs||{};if(a.策略编号)return rs.filter(x=>x.策略编号===a.策略编号);let code=a.物料编码||a.对象编码||'',plant=a.工厂编码||'';return rs.filter(x=>x.对象编码===code&&(!plant||x.工厂编码===plant))}
function bizObjsForStrategy(s){let out=[];for(let o of catalog.biz){if(!o.refs||!o.refs.length)continue;let doId=o.refs[0][0],d=catalog.data.find(x=>x.id===doId&&x.v===o.refs[0][1]);if(!d)continue;let hit=d.rows.some(r=>{let mat=d.cols.includes('物料编码')?r[d.cols.indexOf('物料编码')]:'',code=d.cols.includes('对象编码')?r[d.cols.indexOf('对象编码')]:'',pl=d.cols.includes('工厂编码')?r[d.cols.indexOf('工厂编码')]:'';return (mat===s.对象编码||code===s.对象编码)&&(!pl||pl===s.工厂编码)});if(hit)out.push(o)}return out}
function inspectExtras(n){let r=current.r,bs=(r&&r[15].bindings)||[],mIds=bs.map(x=>'<a class="pill blue" href="./模型目录.html#metric/'+esc(x.id)+'">'+esc(x.name)+' v'+x.v+'</a>').join(' ')||'<small>当前模型未绑定指标</small>';let list=strategiesForNode(n);let st=list.length?list.map(s=>'<div class="rule"><b>'+esc(s.策略编号+' · '+s.策略名称)+'</b><br><small>'+esc(String(s.策略正文||'').slice(0,56))+'…</small> '+B('回溯到指标与对象','strategyTrace("'+esc(s.策略编号)+'")','link')+'</div>').join(''):'<small>当前对象未匹配到策略条目（按对象编码 + 工厂编码匹配）</small>';return '<h3>指标绑定</h3><div class="flex">'+mIds+'</div><div class="flex" style="margin-top:6px">'+(r?'<a class="pill" href="./模型目录.html#business/'+esc(r[15].id)+'">回到业务模型 · '+esc(r[0])+'</a>':'')+(n.obj?'<a class="pill" href="./业务对象管理.html?maintain='+esc(n.obj.id)+'">维护业务对象</a>':'')+'</div><h3>策略关联</h3>'+st+'<p class="sub">演示数据 · 合成样本；策略按对象编码 + 工厂编码匹配。</p>'}
function strategyTrace(id){
 let rows=strategyRows();if(id)rows=rows.filter(s=>s.策略编号===id);
 let html=rows.map(s=>{let objs=bizObjsForStrategy(s),objIds=objs.map(o=>o.id);let ms=models.filter(x=>x.r&&x.r[9]&&x.r[9].nodes.some(n=>objIds.some(oid=>n.name.endsWith(' · '+oid))));let mets=[];ms.forEach(x=>(x.r[15].bindings||[]).forEach(b=>{if(!mets.some(y=>y.id===b.id))mets.push(b)}));let dos=[];objs.forEach(o=>o.refs.forEach(rf=>{let d=catalog.data.find(x=>x.id===rf[0]&&x.v===rf[1]);if(d&&!dos.some(y=>y.id===d.id))dos.push(d)}));return '<div class="rule"><h3>'+esc(s.策略编号+' · '+s.策略名称)+'</h3><p>'+esc(s.策略正文||'')+'</p>'+dl({'适用场景':s.适用场景||'—','对象编码 / 工厂 / OEM':[s.对象编码,s.工厂编码,s.OEM编码].join(' / ')+'（OEM '+s.适用场景+'）'})+'<h3>① 策略条目（数据对象）</h3><div class="flex"><a class="pill" href="./数据对象管理.html?maintain=do-d4cb835a">产销·策略条目 v1（do-d4cb835a）</a></div><h3>② 关联业务对象</h3><div class="flex">'+(objs.map(o=>'<a class="pill blue" href="./业务对象管理.html?maintain='+esc(o.id)+'">'+esc(o.name)+' v1</a>').join(' ')||'<small>无</small>')+'</div><h3>③ 关联业务模型</h3><div class="flex">'+(ms.map(m=>'<a class="pill" href="./模型目录.html#business/'+esc(m.r[15].id)+'">'+esc(m.r[0])+'</a>').join(' ')||'<small>无</small>')+'</div><h3>④ 关联指标</h3><div class="flex">'+(mets.map(m=>'<a class="pill blue" href="./模型目录.html#metric/'+esc(m.id)+'">'+esc(m.name)+' v'+m.v+'</a>').join(' ')||'<small>无</small>')+'</div><h3>⑤ 关联数据对象</h3><div class="flex">'+(dos.map(d=>'<a class="pill" href="./数据对象管理.html?maintain='+esc(d.id)+'">'+esc(d.name)+' v'+d.v+'（'+esc(d.id)+'）</a>').join(' ')||'<small>无</small>')+'</div><p class="sub">演示数据 · 合成样本；回溯链路：策略 ↔ 指标 ↔ 业务模型 ↔ 业务对象 ↔ 数据对象。</p></div>'}).join('')||'<div class="empty">未匹配到策略条目</div>';
 modal('策略回溯 · 从策略到指标 / 业务对象 / 数据对象',html)
}

;(function(){let st=document.createElement('style');st.textContent='#info .pill{white-space:normal;max-width:100%;height:auto;line-height:1.45;text-align:left;padding:3px 10px} #info .flex{flex-wrap:wrap} #info .rule{word-break:break-word}';document.head.appendChild(st)})()

/* kg-v3：业务结构（类型层） / 实际数据（实例层）语义分离、两条完整模拟实例链、三预置视图 */
;(function(){
 const V3_IDS=['b-seed-bm-panorama','b-seed-bm-promo','b-seed-bm-trial'];
 const CLR={promo:'#245fda',trial:'#8252bd',shared:'#087e76',strategy:'#a36616',gap:'#c0382b'};
 const SHARED=['周生产计划','供应商产能','库存快照','合格库存'];
 const OBJ_START={};window.__kgv3={pos:{},W:0,H:0};
 const _o={reset,choose,heading,browse,graph,inspect,explore,preset,presetBar,typeView,draw,selectNode,selectEdge,center,refresh,route,switchView,restore};
 let rFilter={scene:'',plant:'',week:'',status:''},tFilter={scene:'',type:'',q:''},tSort={key:'gap',dir:-1},routeRowsCache=[],routeMap={};
 function v3model(){return !!(current&&current.r&&current.r[15]&&V3_IDS.indexOf(current.r[15].id)>=0)}
 function demoStore(){return (window.__OFFLINE_SEED__&&window.__OFFLINE_SEED__.brain&&window.__OFFLINE_SEED__.brain.kg_demo)||null}
 function cardShort(c){return ({'一对多':'1:N','多对一':'N:1','多对多':'N:M','一对一':'1:1'})[c]||c||''}
 function keysOf(e){let k=e&&e.keys;if(!k)return '';if(typeof k==='string')return k;return k.map(x=>Array.isArray(x)?x[0]:x).join('、')}
 function isShared(t){return SHARED.indexOf(t)>=0}
 function domainOf(type,chain){if(type==='策略条目')return '策略规则';if(isShared(type))return '共享实体';return chain==='promo'?'双十一备料':'试产计划'}
 function domColor(dom){dom=String(dom||'');if(dom.indexOf('策略')>=0)return CLR.strategy;if(dom.indexOf('试产')>=0)return CLR.trial;if(dom.indexOf('双十一')>=0)return CLR.promo;if(dom.indexOf('共享')>=0)return CLR.shared;return '#214e96'}
 function modelObjMap(){let m={};catalog.biz.forEach(o=>{let t=o.name.split(' · ')[0];if(!m[t])m[t]=o});return m}
 function objSrc(o){if(!o)return '演示数据 · 合成样本';let a=[];o.refs.forEach(rf=>{let d=catalog.data.find(x=>x.id===rf[0]&&x.v===rf[1]);if(d&&!a.includes(d.source+' · '+d.name+' v'+d.v))a.push(d.source+' · '+d.name+' v'+d.v)});return a.join('、')||'演示数据 · 合成样本'}

 /* ---------- 结构层 ---------- */
 function structLayout(sid){
  if(sid==='b-seed-bm-promo')return {W:1240,H:410,p:{'营销活动':[82,98],'活动物料':[292,98],'周销售计划':[502,98],'周生产计划':[712,98],'库存快照':[922,98],'合格库存':[1132,98],'供应商产能':[922,304],'策略条目':[712,304]}}
  if(sid==='b-seed-bm-trial')return {W:1240,H:400,p:{'试产活动':[82,104],'试产订单':[292,104],'周生产计划':[502,104],'合格库存':[712,104],'供应商产能':[922,318],'策略条目':[502,318]}}
  return {W:1360,H:540,p:{'营销活动':[100,130],'活动物料':[300,130],'周销售计划':[500,130],'库存快照':[760,105],'合格库存':[980,105],'周生产计划':[760,280],'供应商产能':[980,420],'策略条目':[700,435],'试产活动':[1200,140],'试产订单':[1200,300]}}
 }
 function buildStruct(){
  let r=current.r,ns=r[9].nodes,defs=r[9].edges,om=modelObjMap();
  let types=ns.map(x=>clean(x.name)),objs=ns.map(n=>catalog.biz.find(x=>x.name+' · v'+x.v+' · '+x.id===n.name)||om[clean(n.name)]);
  let srcs=[];objs.forEach(o=>{if(!o)return;o.refs.forEach(rf=>{let d=catalog.data.find(x=>x.id===rf[0]&&x.v===rf[1]);if(d){let s=d.source+' · '+d.name+' v'+d.v;if(!srcs.includes(s))srcs.push(s)}})});
  let data={types,defs,objs,srcs,problems:[],nodes:ns.map((n,t)=>({t,name:types[t],attrs:{},obj:objs[t]})),edges:defs};
  let net2={nodes:ns.map((n,t)=>({t,name:types[t],type:types[t],domain:n.type||'业务对象',shared:isShared(types[t])||String(n.type||'').indexOf('共享')>=0,obj:objs[t],role:types[t],attrs:{身份属性:(objs[t]&&objs[t].identity||[]).join('、')||'见对象定义',领域:n.type||'业务对象'},src:objSrc(objs[t])})),edges:defs.map((e,i)=>({a:e.a,b:e.b,label:e.label,card:e.card,keys:e.keys,conditions:e.conditions||[],def:i,id:'关系定义 '+(i+1)}))};
  return {data,net:net2};
 }

 /* ---------- 实际数据层 ---------- */
 const ACT_LAYOUT={
  promo:{W:1240,H:410,p:{act:[82,96],mat:[292,96],sales:[502,96],prod:[712,96],stock:[922,96],qualified:[1132,96],capacity:[1132,304],strategy:[922,304]}},
  trial:{W:1240,H:410,p:{tact:[82,96],torder:[292,96],tprod:[502,96],tqualified:[712,96],tstrategy:[502,300],tcapacity:[922,300]}},
  pano:{W:1240,H:720,p:{act:[82,96],mat:[292,96],sales:[502,96],prod:[712,96],stock:[922,96],qualified:[1132,96],capacity:[1132,280],strategy:[922,280],tact:[82,470],torder:[292,470],tprod:[502,470],tqualified:[712,470],tstrategy:[502,660],tcapacity:[922,660]}}
 };
 function buildActual(){
  let dm=demoStore()||{},sid=current.r[15].id,types=current.r[9].nodes.map(n=>clean(n.name)),om=modelObjMap();
  let ckeys=sid==='b-seed-bm-panorama'?['promo','trial']:[sid==='b-seed-bm-promo'?'promo':'trial'];
  let pl=ACT_LAYOUT[sid==='b-seed-bm-promo'?'promo':sid==='b-seed-bm-trial'?'trial':'pano']||ACT_LAYOUT.promo,W=pl.W,H=pl.H;
  let nodes=[],edges=[],pmeta=[],srcs=[];
  ckeys.forEach(ck=>{
   let ch=(dm.chains||{})[ck];if(!ch)return;
   let base={},startIdx=nodes.length,eStart=edges.length;
   ch.nodes.forEach(nd=>{
    let t=types.indexOf(nd.type);if(t<0)t=0;
    let p=pl.p[nd.key]||[100,100];
    base[nd.key]=nodes.length;
    let o=om[nd.type]||null,src=objSrc(o);
    if(!srcs.includes(src))srcs.push(src);
    nodes.push({t,key:(sid==='b-seed-bm-panorama'?ck+'_':'')+nd.key,code:nd.code,name:nd.code,label:nd.label||nd.type,type:nd.type,chain:ck,domain:domainOf(nd.type,ck),placeholder:!!nd.placeholder,mock:true,plant:nd.plant||'',week:nd.week||'',demand:nd.demand,stock:nd.stock,capacity:nd.capacity,gap:nd.gap,status:nd.status||'模拟实例',x:p[0],y:p[1],attrs:nd.attrs||{},obj:o,src:src,k:o?o.id:''});
   });
   ch.edges.forEach(e=>{
    if(base[e.from]==null||base[e.to]==null)return;
    edges.push({a:base[e.from],b:base[e.to],label:e.label,card:e.card||'',keys:e.keys||'',chain:ck,id:'模拟实例关系 · '+ck});
   });
   let es=[];for(let i=eStart;i<edges.length;i++)es.push(i);
   pmeta.push({ns:Object.values(base),es:es});
  });
  let data={types,nodes,edges,defs:current.r[9].edges,objs:nodes.map(n=>n.obj),srcs,problems:[],target:0};
  let net2={nodes,edges,__paths:pmeta};
  return {data,net:net2};
 }

 function numOf(v){if(v==null||v==='')return null;if(typeof v==='number')return isFinite(v)?v:null;let m=String(v).replace(/,/g,'').match(/-?\d+(?:\.\d+)?/);return m?+m[0]:null}
 function attrNum(n,key){return n&&n.attrs?numOf(n.attrs[key]):null}
 function gapInfo(n){
  if(!n||n.placeholder)return {label:'缺口',value:null,isGap:false};
  let v=n.gap;
  if(n.type==='库存快照')return {label:'安全库存缺口',value:v,isGap:v!=null&&v>0,formula:'安全库存目标 − 期末库存'};
  if(n.type==='周销售计划')return {label:'销售供给缺口',value:v,isGap:v!=null&&v>0,formula:'销售计划需求量 − 期初库存 − 周计划可供给量'};
  if(n.type==='试产订单')return {label:'试产供给缺口',value:v,isGap:v!=null&&v>0,formula:'确认试产订单需求 − 合格库存 − 周计划可供给量'};
  if(n.type==='周生产计划')return {label:'生产供给缺口',value:v,isGap:v!=null&&v>0,formula:'销售/试产需求 − 可用供给'};
  if(n.type==='供应商产能')return {label:'剩余产能',value:v,isGap:false,formula:'供应商周产能 − 已排产占用'};
  return {label:'缺口',value:v,isGap:v!=null&&v>0};
 }
 function selStoreKey(){return 'kgv3sel:'+(current?current.r[15].id:'')+':'+(struct?'struct':'actual')}
 function selRef(n){return n?(struct?'S|'+n.name:'A|'+(n.chain||'')+'|'+n.code):''}
 function saveSel(i){if(!v3model()||!net||!net.nodes||!net.nodes[i])return;try{put(selStoreKey(),{ref:selRef(net.nodes[i]),at:Date.now()})}catch(e){}}
 function findSavedIdx(){let s={};try{s=saved(selStoreKey())}catch(e){}if(!s||!s.ref||!net||!net.nodes)return -1;return net.nodes.findIndex(n=>!n.placeholder&&selRef(n)===s.ref)}
 function firstValidIdx(){if(!net||!net.nodes||!net.nodes.length)return -1;let i=net.nodes.findIndex(n=>!n.placeholder);return i>=0?i:0}
 function syncFilter(i){let s=$('start');if(s&&i>=0&&i<s.options.length&&+s.value!==i)s.value=String(i)}

 /* ---------- 覆盖核心函数 ---------- */
 reset=function(){
  if(!v3model())return _o.reset();
  let b=struct?buildStruct():buildActual();
  current.data=b.data;net=b.net;panoMode=struct;solo=false;
  let restore=!!window.__kgv3RestoreFlag;window.__kgv3RestoreFlag=false;
  let ix=restore?findSavedIdx():-1;if(ix<0)ix=firstValidIdx();if(ix<0)ix=0;
  root=ix;focus=ix;rel=-1;to='';mark=null;hide=[];fold=[];picked=[];back=[];page=0;allRows=false;multi=false;zoom=1;px=py=0;
  rFilter={scene:'',plant:'',week:'',status:''};tFilter={scene:'',type:'',q:''};tSort={key:'gap',dir:-1};
  saveSel(ix);
  paint();
 };
 choose=function(i){
  window.__kgv3RestoreFlag=!!window.__kgv3Boot;
  current=models[i];if(!embed)sessionStorage.setItem('kgSelection',current.id);
  ledger=current.local?{}:saved(current.id);ledger.logs??=[];ledger.chains??=[];ledger.resolved??=[];
  struct=!!current.local||(!!current.r&&current.r[15].id==='b-seed-bm-panorama');
  tab=0;view=0;solo=false;root=0;focus=0;rel=-1;back=[];hide=[];fold=[];picked=[];multi=false;mark=null;zoom=1;px=py=0;to='';
  reset();
  if(q.get('mode')==='actual'&&struct){window.__kgv3RestoreFlag=false;struct=false;reset()}
  if(q.get('mode')==='struct'&&!struct){window.__kgv3RestoreFlag=false;struct=true;reset()}
 };
 typeView=function(i){if(current.local&&!i){toast('草稿只能查看结构');return}window.__kgv3RestoreFlag=false;struct=!!i;reset();if(v3model())toast(struct?'已切换：业务结构（类型层）':'已切换：实际数据（实例层）')};
 explore=function(){
  if(!v3model())return _o.explore();
  paths=[];partial=false;if(!net.nodes.length)return;
  if(!struct&&net.__paths&&net.__paths.length){paths=net.__paths.map(x=>({ns:x.ns.slice(),es:x.es.slice()}));
   if(to){let f=paths.filter(p=>p.ns.some(i=>'n'+i===to||'t'+net.nodes[i].t===to));if(f.length)paths=f}
   return;
  }
  paths=[{ns:net.nodes.map((_,i)=>i),es:net.edges.map((_,i)=>i)}];
 };
 heading=function(){
  let h=_o.heading();
  h=h.replace('>实际数据<','>实际数据（实例层）<').replace('>业务结构<','>业务结构（类型层）<');
  if(v3model())h=h.replace('锁定版本 · ','演示数据 · 合成样本 · 锁定版本 · ');
  return h;
 };
 presetBar=function(){
  let h=_o.presetBar();
  if(v3model()){
   let desc=struct?'当前：业务结构视图（类型层）· 表达模型允许哪些对象与关系；节点主标题=实体类型，线上=关系名 + 基数 + 关键身份属性':'当前：实际数据视图（实例层）· 表达当前实例实际发生了什么；默认展开完整业务路径，缺失下游以虚线占位';
   h=h.replace('演示数据 · 合成样本 · 复用现有图谱画布（网状/路线/明细）',desc);
  }
  return h;
 };
 preset=function(i){
  let id=PRESET10[i][0],ix=models.findIndex(x=>x.id===id);
  if(ix<0){toast('未找到预置模型 '+id);return}
  if(manage())location.hash='';
  window.__kgv3RestoreFlag=false;
  current=models[ix];if(!embed)sessionStorage.setItem('kgSelection',current.id);
  ledger=saved(current.id);ledger.logs??=[];ledger.chains??=[];ledger.resolved??=[];
  tab=0;view=0;struct=i===0;root=0;focus=0;rel=-1;back=[];hide=[];fold=[];picked=[];multi=false;mark=null;zoom=1;px=py=0;to='';solo=false;
  reset();toast(PRESET10[i][1]+' · 演示数据（合成样本）');
 };
 function legendHTML(){
  if(struct){
   return '<div class="kgv3-legend"><b>业务结构视图（类型层）</b>'+
    '<span class="lg"><i style="background:'+CLR.promo+'"></i>双十一备料域</span>'+
    '<span class="lg"><i style="background:'+CLR.trial+'"></i>试产计划域</span>'+
    '<span class="lg"><i style="background:'+CLR.shared+'"></i>共享实体（双环，结构层只出现一次）</span>'+
    '<span class="lg"><i style="background:'+CLR.strategy+'"></i>策略规则（独立节点，非普通业务对象）</span>'+
    '<span class="lg">箭头 = 有向关系，线上 = 关系名 + 基数 + 关键身份属性；节点主标题 = 实体类型</span></div>';
  }
  return '<div class="kgv3-legend"><b>实际数据视图（实例层）</b>'+
   '<span class="lg">全部节点与数值为 <b>模拟数据（合成样本）</b></span>'+
   '<span class="lg"><i style="background:'+CLR.promo+'"></i>双十一实例</span>'+
   '<span class="lg"><i style="background:'+CLR.trial+'"></i>试产实例</span>'+
   '<span class="lg"><i style="background:'+CLR.shared+'"></i>共享实体实例</span>'+
   '<span class="lg"><i style="background:'+CLR.strategy+'"></i>策略条目</span>'+
   '<span class="lg"><i style="background:#fff;border:1.5px dashed #8a9ab0"></i>虚线 = 待生成占位节点</span>'+
   '<span class="lg"><i style="background:'+CLR.gap+'"></i>状态 = 缺口预警 / 偏低</span>'+
   '<span class="lg">编码显示尾段，完整编码见右侧详情</span></div>';
 }
 browse=function(){
  let h=_o.browse();
  if(v3model()){
   h=h.replace('<div class="stage" id="stage"></div>',legendHTML()+'<div class="stage" id="stage"></div>');
   h=h.replace('>直接关联<',struct?'>全部关系<':'>完整路径（默认）<');
   h=h.replace(paths.length+' 条路线',struct?(paths.length+' 条关系路径'):(paths.length+' 条代表链'));
  }
  return h;
 };

 /* ---------- 图形绘制 ---------- */
 function codeTail(c){
  c=String(c||'');
  if(c.indexOf('|')>=0)return c.split('|').slice(-2).join('|');
  let seg=c.split('-');
  if(seg.length>=4&&/^\d{4}$/.test(seg[seg.length-2]))return seg.slice(-4).join('-');
  return c.length>22?'…'+c.slice(-21):c;
 }
 function cardLines(nd){
  let l=[],a=[];
  a.push('工厂 '+(nd.plant||'—'));
  if(nd.week){
   if(nd.type==='策略条目')a.push('生效 '+String(nd.week).split('~')[0].trim());
   else a.push(nd.week);
  }
  if(a.length)l.push(a.join(' · '));
  let b=[];let dLab=nd.type==='库存快照'?'出库':nd.type==='供应商产能'?'排产':nd.type==='周生产计划'?'计划':'需求';
  if(nd.demand!=null)b.push(dLab+' '+nd.demand);if(nd.stock!=null)b.push('库存 '+nd.stock);if(b.length)l.push(b.join(' · '));
  let c=[];if(nd.capacity!=null)c.push('产能 '+nd.capacity);let gi=gapInfo(nd);if(gi&&gi.value!=null)c.push(gi.label+' '+gi.value);if(c.length)l.push(c.join(' · '));
  if(!l.length)l.push(nd.placeholder?'下游实例缺失':'模拟实例');
  return l.slice(0,3);
 }
 function nodeHalf(n,structMode){
  if(structMode)return {w:n&&n.shared?95:88,h:n&&n.shared?43:38};
  return {w:86,h:52};
 }
 function edgeSvg(structMode){
  return net.edges.map((e,i)=>{
   let p=window.__kgv3.pos[e.a],q=window.__kgv3.pos[e.b];if(!p||!q)return '';
   let x=p[0],y=p[1],u=q[0],v=q[1],dx=u-x,dy=v-y;
   let A=nodeHalf(net.nodes[e.a],structMode),B=nodeHalf(net.nodes[e.b],structMode);
   let sx,sy,ex,ey,d,lx,ly,horiz=false;
   if(Math.abs(dx)<50){
    let sgn=dy>=0?1:-1;
    sx=x;sy=y+sgn*A.h;ex=u;ey=v-sgn*B.h;
    d='M'+sx+' '+sy+' C'+sx+' '+(sy+sgn*70)+' '+ex+' '+(ey-sgn*70)+' '+ex+' '+ey;
    lx=(sx+ex)/2;ly=(sy+ey)/2;
   } else if(Math.abs(dx)<150){
    let sgn=dy>=0?1:-1;
    let ys=y+sgn*A.h,ye=v-sgn*B.h;
    d='M'+x+' '+ys+' C'+x+' '+(ys+sgn*60)+' '+u+' '+(ye-sgn*60)+' '+u+' '+ye;
    sx=x;sy=ys;ex=u;ey=ye;lx=(x+u)/2;ly=(ys+ye)/2;
   } else {
    let sgn=dx>0?1:-1;
    sx=x+sgn*A.w;sy=y;ex=u-sgn*B.w;ey=v;
    let mx=(sx+ex)/2;
    d='M'+sx+' '+sy+' C'+mx+' '+sy+' '+mx+' '+ey+' '+ex+' '+ey;
    lx=(sx+ex)/2;ly=(sy+ey)/2;horiz=Math.abs(dy)<4&&Math.abs(dx)>140;
    if(horiz)ly=sy-A.h-8;
   }
   let sc=cardShort(e.card),l1=e.label+(sc?' '+sc:''),l2=keysOf(e),hi=rel===i;
   return '<g class="edge" onclick="selectEdge('+i+')"><title>'+esc(net.nodes[e.a].name+' → '+e.label+' → '+net.nodes[e.b].name)+'</title><path d="'+d+'" fill="none" stroke="transparent" stroke-width="18"/><path d="'+d+'" marker-end="url(#'+(hi?'arrowV3h':'arrowV3')+')" fill="none" stroke="'+(hi?'#1d60db':'#8fa9cd')+'" stroke-width="'+(hi?1.8:1.35)+'"/>'+
    '<text x="'+lx+'" y="'+(ly-4)+'" text-anchor="middle" font-size="12" font-weight="600" fill="#2c4c76" stroke="#fff" stroke-width="4.5" paint-order="stroke">'+esc(l1)+'</text>'+
    (l2?'<text x="'+lx+'" y="'+(ly+13)+'" text-anchor="middle" font-size="10.2" fill="#627a9b" stroke="#fff" stroke-width="4" paint-order="stroke">'+esc(l2)+'</text>':'')+'</g>';
  }).join('');
 }
 function structNodeSvg(n,i){
  let [x,y]=window.__kgv3.pos[i],c=domColor(n.domain),hi=(focus===i&&rel<0)||picked.includes(i);
  let outer=n.shared?'<rect x="-95" y="-43" width="190" height="86" rx="18" fill="none" stroke="'+c+'" stroke-width="1.5" opacity=".5"/>':'';
  let tag=(n.domain||'')+(n.shared&&n.domain!=='共享实体'?' · 共享':'');
  return '<g class="node" transform="translate('+x+' '+y+')" onclick="selectNode('+i+')"><title>'+esc(n.name+' · '+(n.domain||'')+'（业务结构 / 类型层）')+'</title>'+outer+
   '<rect x="-88" y="-38" width="176" height="76" rx="'+(n.domain==='策略规则'?6:14)+'" fill="'+(hi?c+'1c':'white')+'" stroke="'+c+'" stroke-width="'+(hi?2.8:1.4)+'"'+(n.domain==='策略规则'?' stroke-dasharray="7 3"':'')+'/>'+
   '<text y="-19" text-anchor="middle" font-size="10.8" fill="'+c+'">'+esc(tag)+'</text>'+
   (n.shared?'<text x="76" y="-21" text-anchor="end" font-size="9.5" fill="'+c+'">共享</text>':'')+
   '<text y="6" text-anchor="middle" font-weight="700" font-size="17" fill="#1b3559">'+esc(n.name)+'</text>'+
   '<text y="25" text-anchor="middle" font-size="10.2" fill="#6b83a4">'+esc('身份：'+((n.attrs&&n.attrs.身份属性)||'见定义'))+'</text></g>';
 }
 function actualNodeSvg(n,i){
  let [x,y]=window.__kgv3.pos[i],dom=n.domain,c=domColor(dom),hi=(focus===i&&rel<0)||picked.includes(i);
  let statusCol=n.placeholder?'#7b8ba1':(String(n.status).indexOf('缺口')>=0||String(n.status).indexOf('低于')>=0)?CLR.gap:(String(n.status).indexOf('待')>=0?'#7b8ba1':CLR.shared);
  let lines=cardLines(n),ls=lines.map((s,k)=>'<text x="-76" y="'+(k===0?20:k===1?34:48)+'" font-size="10.2" fill="#4c6485">'+esc(s)+'</text>').join('');
  return '<g class="node" transform="translate('+x+' '+y+')" onclick="selectNode('+i+')"><title>'+esc(n.type+' · '+n.code+'（模拟数据）')+'</title>'+
   '<rect x="-86" y="-52" width="172" height="104" rx="13" fill="'+(n.placeholder?'#f8fafc':(hi?c+'16':'white'))+'" stroke="'+(n.placeholder?'#8a9ab0':c)+'" stroke-width="'+(hi?2.8:n.placeholder?1.6:1.5)+'"'+(n.placeholder?' stroke-dasharray="7 4"':'')+'/>'+
   '<text x="-76" y="-35" font-size="11" font-weight="700" fill="'+(n.placeholder?'#7b8ba1':c)+'">'+esc(n.type)+'</text>'+
   '<text x="6" y="-35" text-anchor="middle" font-size="9.6" fill="'+statusCol+'">'+esc(String(n.status).slice(0,6))+'</text>'+
   (n.placeholder?'<text x="76" y="-35" text-anchor="end" font-size="9.5" fill="#7b8ba1">占位</text>':'<rect x="40" y="-47" width="38" height="15" rx="7" fill="#fff4e2"/><text x="59" y="-36" text-anchor="middle" font-size="9.2" fill="#a36616">模拟数据</text>')+
   '<text x="0" y="-14" text-anchor="middle" font-size="12.6" font-weight="700" fill="#19345a">'+esc(codeTail(n.code))+'</text>'+
   '<text x="-76" y="4" font-size="10.2" fill="#6b83a4">'+esc((n.label||n.type).slice(0,17))+'</text>'+ls+'</g>';
 }
 graph=function(s){
  if(!v3model())return _o.graph(s);
  let sid=current.r[15].id,structMode=struct,W,H,pos={};
  if(structMode){
   let lay=structLayout(sid);W=lay.W;H=lay.H;net.nodes.forEach((n,i)=>{pos[i]=lay.p[n.name]||[100,100]});
  } else {
   let _ak=sid==='b-seed-bm-promo'?'promo':sid==='b-seed-bm-trial'?'trial':'pano';W=ACT_LAYOUT[_ak].W;H=ACT_LAYOUT[_ak].H;net.nodes.forEach((n,i)=>{pos[i]=[n.x,n.y]});
  }
  window.__kgv3.pos=pos;window.__kgv3.W=W;window.__kgv3.H=H;
  let zones='';
  if(structMode&&sid==='b-seed-bm-panorama'){
   zones='<g opacity=".9"><rect x="14" y="12" width="570" height="504" rx="16" fill="#245fda08" stroke="#245fda22"/><rect x="600" y="12" width="478" height="504" rx="16" fill="#087e7608" stroke="#087e7622"/><rect x="1094" y="12" width="252" height="504" rx="16" fill="#8252bd08" stroke="#8252bd22"/>'+
    '<text x="28" y="28" font-size="12" font-weight="700" fill="'+CLR.promo+'">双十一备料域（左）</text>'+
    '<text x="614" y="28" font-size="11.5" font-weight="700" fill="'+CLR.shared+'">共享实体（中）· 周生产计划 / 库存域 / 供应商产能只出现一次</text>'+
    '<text x="1108" y="28" font-size="12" font-weight="700" fill="'+CLR.trial+'">试产计划域（右）</text></g>';
  }
  let nodesSvg=net.nodes.map((n,i)=>structMode?structNodeSvg(n,i):actualNodeSvg(n,i)).join('');
  s.innerHTML='<svg viewBox="0 0 '+W+' '+H+'"><defs><marker id="arrowV3" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5.6" markerHeight="5.6" markerUnits="userSpaceOnUse" orient="auto"><path fill="#8fa9cd" d="M0 0L10 5L0 10Z"/></marker><marker id="arrowV3h" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5.6" markerHeight="5.6" markerUnits="userSpaceOnUse" orient="auto"><path fill="#1d60db" d="M0 0L10 5L0 10Z"/></marker></defs><g id="world">'+zones+edgeSvg(structMode)+nodesSvg+'</g></svg><div class="float">'+B('−','scale(.8)')+'<small id="percent"></small>'+B('＋','scale(1.25)')+B('适应','zoom=1;px=py=0;transform()')+'</div>';
  let svg=s.querySelector('svg');
  function transform(){$('world').setAttribute('transform','translate('+(px+W/2)+' '+(py+H/2)+') scale('+zoom+') translate('+(-W/2)+' '+(-H/2)+')');$('percent').textContent=Math.round(zoom*100)+'%'}
  window.transform=transform;transform();
  svg.onwheel=e=>{e.preventDefault();scale(e.deltaY<0?1.1:.9)};
  svg.onpointerdown=e=>{if(e.target.closest('.edge,.node'))return;svg.setPointerCapture(e.pointerId);let x=e.clientX,y=e.clientY,a=px,b=py,k=svg.getScreenCTM().a;svg.onpointermove=t=>{px=a+(t.clientX-x)/k;py=b+(t.clientY-y)/k;transform()};svg.onlostpointercapture=()=>svg.onpointermove=null};
 };

 /* ---------- 右侧详情 ---------- */
 function strategiesForInstanceV3(n){
  if(!n||n.placeholder)return [];
  let rs=strategyRows(),a=n.attrs||{};
  let out;
  if(a.策略编号)out=rs.filter(x=>x.策略编号===a.策略编号);
  else{
   let code=a.物料编码||a.对象编码||'',plant=a.工厂编码||'',oem=a.OEM编码||'';
   if(!code)return [];
   out=rs.filter(x=>x.对象编码===code&&(!plant||x.工厂编码===plant)&&(!oem||x.OEM编码===oem));
  }
  // 实例层匹配后，限定在当前视图实际存在的策略条目中，避免把模型库里其他同范围策略误报为当前实例命中
  if(net&&net.nodes&&n.chain){
   let codes=net.nodes.filter(x=>x.type==='策略条目'&&x.chain===n.chain&&x.attrs&&x.attrs.策略编号).map(x=>x.attrs.策略编号);
   if(codes.length)out=out.filter(x=>codes.indexOf(x.策略编号)>=0);
  }
  return out;
 }
 function infoStruct(n){
  let d=current.data,t=n.t,dm=demoStore()||{};
  let outs=d.defs.filter(e=>e.a===t),ins=d.defs.filter(e=>e.b===t);
  let relHtml=outs.map(e=>'<div class="rule">出向：<b>'+esc(d.types[t]+' → '+e.label+' → '+d.types[e.b])+'</b><br><small>基数 '+esc(cardShort(e.card)||e.card||'未限定')+' · 关键身份属性 '+esc(keysOf(e))+'</small></div>').join('')+
   ins.map(e=>'<div class="rule">入向：<b>'+esc(d.types[e.a]+' → '+e.label+' → '+d.types[t])+'</b><br><small>基数 '+esc(cardShort(e.card)||e.card||'未限定')+' · 关键身份属性 '+esc(keysOf(e))+'</small></div>').join('');
  let bs=(current.r[15].bindings||[]).map(x=>'<a class="pill blue" href="./模型目录.html#metric/'+esc(x.id)+'">'+esc(x.name)+' v'+x.v+'</a>').join(' ')||'<small>当前模型未绑定指标</small>';
  let rules=(dm.strategyRules||[]).map(x=>'<div class="rule"><b>'+esc(x.id+' · 若 '+x.when)+'</b><br><small>→ '+esc(x.action)+'</small></div>').join('')||'<small>暂无规则定义</small>';
  let src=n.src||d.srcs.join('、')||'—';
  $('info').innerHTML='<span class="pill blue">类型定义 · 业务结构（类型层）</span>'+(n.shared?'<span class="pill" style="margin-left:6px">共享实体</span>':'')+
   '<h2 style="margin-top:9px">'+esc(n.name)+'</h2>'+
   '<div class="box">'+esc(n.domain)+(n.domain==='策略规则'?' · 策略规则节点':' · 实体类型')+'<br><small>模型：'+esc(current.name)+' · 当前版本 v'+esc(current.r[8]||'1')+'</small></div>'+
   '<h3>类型定义</h3>'+dl({'实体类型':n.name,'领域归属':n.domain||'—','共享实体':n.shared?'是（结构层只出现一次）':'否','身份属性':(n.obj&&n.obj.identity||[]).join('、')||'见对象定义','当前版本':n.obj?('v'+n.obj.v):'v1','数据来源':src})+
   '<h3>关系定义（方向 · 基数 · 关键身份属性）</h3>'+(relHtml||'<small>暂无关系定义</small>')+
   '<h3>绑定指标（类型可计算口径）</h3><div class="flex">'+bs+'</div>'+
   '<h3>关联策略（规则定义）</h3>'+rules+'<p class="sub">以上为类型层的策略规则定义，不表示任何具体实例已命中策略；实例命中在实际数据视图中按实例属性判断。</p>'+
   '<details><summary>身份与来源依据</summary>'+dl({模型:current.name,身份:n.name,来源:src,版本:n.obj?('v'+n.obj.v+' · '+n.obj.id):current.id})+'</details>'+
   '<div class="flex" style="margin-top:8px"><a class="pill" href="./模型目录.html#business/'+esc(current.r[15].id)+'">回到业务模型</a>'+(n.obj?'<a class="pill" href="./业务对象管理.html?maintain='+esc(n.obj.id)+'">维护业务对象</a>':'')+'</div>';
 }
 function infoEdge(e){
  let isS=struct;
  let html='<span class="pill '+(isS?'blue':'amber')+'">'+(isS?'关系定义 · 结构层':'实例关系 · 模拟数据')+'</span><h2 style="margin-top:9px">'+esc(e.label)+'</h2>'+
   '<div class="box">'+esc(net.nodes[e.a].type||net.nodes[e.a].name)+' <b>→ '+esc(e.label)+' →</b> '+esc(net.nodes[e.b].type||net.nodes[e.b].name)+'<br><small>有向关系：起点 → 关系名 → 终点</small></div>'+
   dl({'起点':net.nodes[e.a].name,'终点':net.nodes[e.b].name,'关系名称':e.label,'基数':cardShort(e.card)||e.card||'未限定','关键身份属性':keysOf(e)||'—','方向':net.nodes[e.a].name+' → '+e.label+' → '+net.nodes[e.b].name,'模型':current.name,'数据声明':isS?'结构定义 · 演示数据（合成样本）':'实例关系 · 模拟数据（合成样本）'});
  $('info').innerHTML=html;
 }
 function kpiMetric(list,name){return (list||[]).find(m=>m.name===name)||null}
 function valWithUnit(m){return String(m&&m.value!=null?m.value:'—')}
 function kpiHTML(label,m){
  if(!m)return '<div class="kgv5-kpi"><small>'+esc(label)+'</small><b>—</b></div>';
  return '<div class="kgv5-kpi"><small>'+esc(label)+'</small><b>'+esc(valWithUnit(m))+'</b><small>单位：'+esc(m.unit)+' · '+esc(m.period||'')+' · 推演值：'+(m.derived==='是'?'是':'否')+'</small></div>';
 }
 function gapExplain(n){
  let a=n.attrs||{};
  if(n.placeholder)return '占位节点：下游实例尚未生成，按结构关系保留虚线位置，不伪造缺口值与策略命中。';
  if(n.type==='库存快照')return '安全库存缺口 = 安全库存目标（'+esc(a['安全库存']||'350 台')+'）− 期末库存（'+esc(a['期末库存']||'50 台')+'）= '+esc(n.gap!=null?n.gap+' 台':'—')+'；与周销售计划的“销售供给缺口 50 台”不是同一口径（该缺口用于判断安全库存是否被覆盖）。';
  if(n.type==='周销售计划')return '销售供给缺口 = 销售计划需求量（'+esc(a['销售计划需求量']||'800 台')+'）− 期初库存（'+esc(a['期初库存']||'350 台')+'）− 周计划可供给量（'+esc(a['已落实生产']||'400 台')+'）= '+esc(n.gap!=null?n.gap+' 台':'—')+'；与库存快照的“安全库存缺口 300 台”属于不同范围，不混算。';
  if(n.type==='试产订单')return '试产供给缺口 = 确认试产订单需求（'+esc(a['确认订单量']||'200 台')+'）− 合格库存（'+esc(a['合格库存']||'100 台')+'）− 周计划可供给量（'+esc(a['周计划可供给量']||'60 台')+'）= '+esc(n.gap!=null?n.gap+' 台':'—')+'。';
  if(n.type==='周生产计划')return '产能约束：周生产计划 ≤ 供应商周产能；当前 '+esc(a['周生产计划量（已落实生产）']||a['已落实生产（可供给量）']||'—')+' ≤ '+esc(a['供应商周产能']||'—')+'。策略由本实例按实例属性匹配/参考，再指向策略条目。';
  if(n.type==='供应商产能')return '剩余产能 = 供应商周产能（'+esc(a['供应商周产能']||'—')+'）− 已排产占用（'+esc(a['已排产占用']||'—')+'）= '+esc(n.gap!=null?n.gap+' 台':'—')+'；受约束对象是周生产计划，不是合格库存。';
  let gi=gapInfo(n);return gi.value!=null?(esc(gi.label)+' '+esc(gi.value)+(gi.formula?'（'+esc(gi.formula)+'）':'')):'该实例不承载缺口指标。';
 }
 function infoActual(n){
  let dm=demoStore()||{},chain=n.chain||'promo',ms=strategiesForInstanceV3(n),ml=(dm.metrics||{})[chain]||[];
  let chainSt=net.nodes.find(x=>x.chain===chain&&x.type==='策略条目');
  let chainStCode=chainSt&&chainSt.attrs?chainSt.attrs.策略编号:'';
  let matchDirect=ms.map(s=>{
   let a=n.attrs||{};
   let basis=a.策略编号?('策略编号 '+a.策略编号+' = 实例策略编号（策略节点本身）'):('实例属性匹配：物料/对象编码 '+(a.物料编码||a.对象编码||'—')+' = 策略对象编码；工厂编码 '+(a.工厂编码||'—')+' = 策略工厂编码；OEM编码 '+(a.OEM编码||'—')+' = 策略 OEM编码');
   let hitInst=net.nodes.filter(x=>x.type!=='策略条目'&&strategiesForInstanceV3(x).some(z=>z.策略编号===s.策略编号)).map(x=>x.code).join('、');
   return '<div class="rule"><b>'+esc(s.策略编号+' · '+s.策略名称)+'</b> '+(s.发布状态?'<span class="pill">'+esc(s.发布状态)+'</span>':'')+'<br><small>匹配依据：'+esc(basis)+'</small><br><small>策略正文：'+esc(String(s.策略正文||'').slice(0,70))+'…</small>'+(hitInst?'<br><small>命中实例（按实例属性匹配）：'+esc(hitInst)+'</small>':'')+'<br>'+B('回溯到指标与对象','strategyTrace("'+esc(s.策略编号)+'")','link')+'</div>';
  }).join('');
  let match=matchDirect||'<small>'+(n.placeholder?'占位节点不判定策略命中（无完整实例属性）。':'未直接命中策略条目（按实例属性 物料编码/对象编码 + 工厂编码 + OEM编码 匹配）。')+'</small>';
  if(!ms.length&&chainSt){
   match+='<div class="rule"><b>链级参考策略：'+esc(chainStCode+' · '+(chainSt.attrs.策略名称||''))+'</b><br><small>本实例属性未直接匹配策略；此处仅展示所属链路的策略条目，不作为本实例命中判定。周生产计划 → 命中/参考 → 策略条目。</small><br>'+B('回溯到指标与对象','strategyTrace("'+esc(chainStCode)+'")','link')+'</div>';
  }
  let rules=((dm.ruleEval||{})[chain]||[]).map(x=>'<div class="rule"><b>'+esc(x.rule+' · '+x.desc)+'</b> <span class="pill '+(x.hit?'amber':'')+'">'+(x.hit?'命中':'未命中')+'</span><br><small>'+esc(x.condition)+' → '+esc(x.action)+'</small></div>').join('');
  let mets=ml.map(m=>'<div class="mcard"><div class="line"><b>'+esc(m.name)+'</b><span class="pill blue">'+esc(valWithUnit(m))+'</span></div><small>单位：'+esc(m.unit)+' · 统计周期：'+esc(m.period)+' · 是否推演值：'+(m.derived==='是'?'是':'否')+' · 证据等级：'+esc(m.evidence)+'</small><br><small>分子：'+esc(m.numerator)+'　分母：'+esc(m.denominator)+'</small><br><small>公式：'+esc(m.formula)+'</small>'+(m.note?'<br><small>备注：'+esc(m.note)+'</small>':'')+'<br><small>来源对象：'+esc(m.source)+'</small></div>').join('');
  let cal=(dm.calibers||[]).map(x=>'<div class="rule"><b>'+esc(x.name)+'</b>：'+esc(x.formula)+' <small>（例：'+esc(x.example)+'）</small></div>').join('');
  let attrs=Object.assign({},n.attrs);if(n.placeholder)attrs['节点状态']='占位节点（待生成）';
  let chainTitle=(dm.chains&&dm.chains[chain]&&dm.chains[chain].title)||chain;
  let gapName=chain==='trial'?'试产供给缺口':'销售供给缺口';
  let headLab=String(n.label||'').trim();
  if(headLab.indexOf(n.type)===0)headLab=headLab.slice(n.type.length).trim();
  if(headLab&&headLab.slice(-n.type.length)===n.type)headLab=headLab.slice(0,-n.type.length).trim();
  headLab=headLab.replace(/^[·\s\-]+|[·\s\-]+$/g,'');
  let headTxt=n.type+(headLab&&headLab!==n.type?' · '+headLab:'');
  let kpis='<div class="kgv5-kpis">'+
   kpiHTML(gapName,kpiMetric(ml,'供给缺口'))+
   kpiHTML('预计期末库存',kpiMetric(ml,'预计期末库存'))+
   kpiHTML('计划达成率',kpiMetric(ml,'计划达成率'))+
   kpiHTML('安全库存达成率',kpiMetric(ml,'安全库存达成率'))+
   kpiHTML('活动目标销量',kpiMetric(ml,'活动目标销量'))+
   kpiHTML('促销增量与 ROI',kpiMetric(ml,'促销增量与 ROI'))+'</div>';
  $('info').innerHTML='<span class="pill amber">实际数据 · 实例（模拟数据）</span>'+(n.placeholder?'<span class="pill" style="margin-left:6px">虚线占位</span>':'')+
   '<h2 style="margin-top:9px">'+esc(headTxt)+'</h2>'+
   '<div class="box"><b>'+esc(n.type)+'</b> · <span style="word-break:break-all">'+esc(n.code)+'</span><br><small>工厂 '+esc(n.plant||'—')+' · 业务周 '+esc(n.week||'—')+' · 状态 '+esc(n.status||'—')+'</small><br><small>工厂与节点同源（实例字段 plant='+(n.plant?esc(n.plant):'空（活动级/不适用）')+'），完整编码见上。</small></div>'+
   (n.placeholder?'<div class="box" style="border-style:dashed">当前实例缺失，按结构关系显示虚线占位节点，不伪造数据。</div>':'')+
   '<div class="box kgv5-gapbox"><b>缺口与口径说明</b><br><small>'+gapExplain(n)+'</small></div>'+
   '<h3>'+(n.placeholder?'关键指标速览（所属链路参考 · 非占位节点自身数据）':'关键指标速览（指标实际值）')+'</h3>'+kpis+
   '<h3>命中策略（实例层）</h3>'+match+
   '<h3>实例属性</h3>'+dl(attrs)+
   '<h3>指标实际值明细（'+esc(chainTitle)+'链 · '+ml.length+' 项绑定指标'+(n.placeholder?' · 链路参考':'')+'）</h3>'+mets+
   '<h3>策略规则评估（模拟）</h3>'+rules+
   '<h3>计算口径</h3>'+cal+
   '<h3>数据来源 · 版本 · 模拟标识 · 证据链路</h3>'+dl({'数据来源':n.src||'演示数据 · 合成样本','数据版本':'演示种子 DEMO-V1（合成样本）'+(n.obj?' · 业务对象 v'+n.obj.v+' · 模型 v'+(current.r[8]||'1'):''),'模拟数据标识':'是 · 模拟数据（合成样本），不代表真实业务数据','证据等级':'B · 演示数据（合成样本）；指标数值按公式推演，逐项证据等级见“指标实际值明细”','证据链路':(n.obj?n.obj.name+' v'+n.obj.v+' → ':'')+n.type+' → 实例 '+n.code+' → '+ml.length+' 个绑定指标 → '+(ms.length?ms.map(s=>s.策略编号).join(' / '):'无策略命中')})+
   '<div class="flex" style="margin-top:8px"><a class="pill" href="./模型目录.html#business/'+esc(current.r[15].id)+'">查看业务结构定义</a>'+(n.obj?'<a class="pill" href="./业务对象管理.html?maintain='+esc(n.obj.id)+'">维护业务对象</a>':'')+'</div>';
 }
 function infoMulti(){
  let items=picked.map(i=>({i,n:net.nodes[i]})).filter(x=>x.n);
  if(!items.length)return;
  let totalDemand=0,totalGap=0,weeks=[],chainSet={},strat={},abChains={};
  items.forEach(({n})=>{
   let d=numOf(n.demand);if(d!=null)totalDemand+=d;
   let gi=gapInfo(n);if(gi.isGap)totalGap+=(gi.value||0);
   let wk=String(n.week||'').match(/W\d+/);if(wk&&weeks.indexOf(wk[0])<0)weeks.push(wk[0]);
   if(n.chain)chainSet[n.chain]=1;
   strategiesForInstanceV3(n).forEach(s=>{strat[s.策略编号]=s.策略名称||''});
  });
  Object.keys(chainSet).forEach(ck=>{
   if(net.nodes.some(n=>n.chain===ck&&gapInfo(n).isGap))abChains[ck]=1;
   let st=net.nodes.find(n=>n.chain===ck&&n.type==='策略条目');
   if(st&&st.attrs&&st.attrs.策略编号)strat[st.attrs.策略编号]=st.attrs.策略名称||'';
  });
  let stratList=Object.keys(strat).map(k=>'<div class="rule"><b>'+esc(k+' · '+(strat[k]||''))+'</b> '+B('回溯','strategyTrace("'+esc(k)+'")','link')+'</div>').join('')||'<small>所选实例未匹配到策略条目</small>';
  let oneList=items.map(({i,n})=>'<div class="rule"><button class="link kgv5-linkrow" onclick="kgV5ShowOne('+i+')">'+esc(n.type+' · '+codeTail(n.code))+' → 查看单条详情</button><br><small>'+esc(n.label||'')+' · 工厂 '+esc(n.plant||'—')+' · '+esc(n.week||'—')+'</small></div>').join('');
  let cards='<div class="kgv5-kpis">'+
   '<div class="kgv5-kpi"><small>总需求（所选实例字段合计）</small><b>'+esc(fmtNum(totalDemand))+' <span>台</span></b></div>'+
   '<div class="kgv5-kpi"><small>总缺口（缺口项合计）</small><b>'+esc(fmtNum(totalGap))+' <span>台</span></b></div>'+
   '<div class="kgv5-kpi"><small>异常路线数</small><b>'+esc(String(Object.keys(abChains).length))+' <span>条</span></b></div>'+
   '<div class="kgv5-kpi"><small>受影响周次</small><b>'+esc(weeks.length?weeks.join('、'):'—')+'</b></div></div>';
  $('info').innerHTML='<span class="pill amber">多选汇总对比</span><span class="pill" style="margin-left:6px">已选 '+items.length+' 个实例</span>'+
   '<h2 style="margin-top:9px">多选实例汇总</h2>'+
   '<div class="box"><small>点击画布节点或明细表复选框可增减选择；总需求按所选实例 demand 字段直接累加（同链上下游同时选中时未去重）。</small></div>'+
   cards+
   '<h3>命中策略列表</h3>'+stratList+
   '<h3>查看单条详情</h3>'+oneList+
   '<div class="flex" style="margin-top:8px">'+B('清空多选','kgV5ClearPick()','soft tiny')+'</div>';
 }
 function fmtNum(v){if(v==null||v==='')return '—';let n=Number(v);return isFinite(n)?n.toLocaleString('zh-CN'):String(v)}
 function infoStructOrActual(n){
  if(struct)return infoStruct(n);
  infoActual(n);
 }
 inspect=function(){
  if(!v3model())return _o.inspect();
  let n=net.nodes[focus]||net.nodes[0];if(!n)return;
  if(rel>=0&&net.edges[rel]){infoEdge(net.edges[rel]);return}
  if(!struct&&picked.length){infoMulti();return}
  infoStructOrActual(n);
 };

 /* ---------- v5：筛选器 / 画布 / 右侧详情一致，保存有效选择 ---------- */
 selectNode=function(i){
  if(!v3model())return _o.selectNode(i);
  if(i<0||i>=net.nodes.length)return;
  if(multi){picked=picked.includes(i)?picked.filter(j=>j!==i):picked.concat(i);focus=i;root=i;rel=-1;syncFilter(i);saveSel(i);draw();return}
  focus=i;root=i;rel=-1;picked=[];syncFilter(i);saveSel(i);draw();
 };
 center=function(i){
  if(!v3model())return _o.center(i);
  if(i<0||i>=net.nodes.length)return;
  back.push({root,to,zoom,px,py});root=i;focus=i;to='';fold=fold.filter(x=>x!==i);rel=-1;picked=[];multi=false;view=0;page=0;allRows=false;mark=null;zoom=1;px=py=0;
  syncFilter(i);saveSel(i);paint();
 };
 refresh=function(){
  if(!v3model())return _o.refresh();
  mark=null;focus=root;rel=-1;page=0;zoom=1;px=py=0;allRows=false;syncFilter(root);saveSel(root);paint();
 };
 route=function(i){
  if(!v3model())return _o.route(i);
  let p=paths[i];if(!p)return;let idx=p.ns[p.ns.length-1];view=0;mark=i;root=idx;focus=idx;rel=-1;picked=[];multi=false;syncFilter(idx);saveSel(idx);paint();
 };

 /* ---------- v5：线路图矩阵 / 明细表 ---------- */
 function findChainNode(ck,type){return net.nodes.find(n=>n.chain===ck&&n.type===type)}
 function chainStrategy(ck){let st=findChainNode(ck,'策略条目');return st&&st.attrs&&st.attrs.策略编号?{code:st.attrs.策略编号,name:st.attrs.策略名称||''}:null}
 function buildRouteRows(){
  let sid=current.r[15].id,rows=[];
  let ckeys=sid==='b-seed-bm-panorama'?['promo','trial']:(sid==='b-seed-bm-promo'?['promo']:['trial']);
  ckeys.forEach(ck=>{
   if(!net.nodes.some(n=>n.chain===ck))return;
   let st=chainStrategy(ck);
   if(ck==='promo'){
    let sales=findChainNode(ck,'周销售计划'),prod=findChainNode(ck,'周生产计划'),cap=findChainNode(ck,'供应商产能'),act=findChainNode(ck,'营销活动'),mat=findChainNode(ck,'活动物料');
    if(!sales)return;
    let actLabel=(act&&(act.label||act.code))||'双十一备料';
    let plant=sales.plant||'';
    let material=(mat&&mat.attrs&&mat.attrs['物料名称']?mat.attrs['物料名称']:'ZERO 18')+(mat&&mat.attrs&&mat.attrs['物料编码']?'（'+mat.attrs['物料编码']+'）':'');
    let gap=attrNum(sales,'供给缺口')??sales.gap;
    rows.push({uid:'promo-'+(sales.week||'W45'),scene:'promo',sceneLabel:'双十一备料',activity:actLabel,plant:plant,material:material,week:sales.week||'',demand:attrNum(sales,'销售计划需求量')??sales.demand,stock:attrNum(sales,'期初库存')??sales.stock,gap:gap,prodQty:attrNum(prod,'周计划可供给量')??(prod?prod.demand:null),capacity:cap?attrNum(cap,'供应商周产能'):null,strategy:st?st.code:'未命中',strategyName:st?st.name:'',status:(gap||0)>0?'缺口预警':'正常',synthetic:false,nodeIndex:net.nodes.indexOf(sales),code:sales.code,typeLabel:'周销售计划'});
    if(plant==='1200'){
     [{week:'2026-W44',demand:520,stock:100,prodQty:300,gap:120},{week:'2026-W46',demand:450,stock:150,prodQty:300,gap:0}].forEach(x=>{
      rows.push(Object.assign({uid:'promo-'+x.week,scene:'promo',sceneLabel:'双十一备料',activity:actLabel,plant:plant,material:material,capacity:cap?attrNum(cap,'供应商周产能'):600,strategy:st?st.code:'未命中',strategyName:st?st.name:'',status:x.gap>0?'缺口预警':'正常',synthetic:true,nodeIndex:net.nodes.indexOf(sales),code:'DEMO-PROMO-'+plant+'-'+x.week,typeLabel:'周销售计划'},x));
     });
    }
   }else{
    let order=findChainNode(ck,'试产订单'),prod=findChainNode(ck,'周生产计划'),cap=findChainNode(ck,'供应商产能'),act=findChainNode(ck,'试产活动');
    if(!order)return;
    let plant=order.plant||'',mat=order.attrs&&order.attrs['物料名称']?order.attrs['物料名称']:'ZERO Air 15';
    mat+=(order.attrs&&order.attrs['物料编码']?'（'+order.attrs['物料编码']+'）':'');
    let gap=attrNum(order,'试产供给缺口')??order.gap;
    rows.push({uid:'trial-'+(order.week||'W44'),scene:'trial',sceneLabel:'试产计划',activity:(act&&(act.label||act.code))||'试产计划',plant:plant,material:mat,week:order.week||'',demand:attrNum(order,'确认订单量')??order.demand,stock:attrNum(order,'合格库存')??order.stock,gap:gap,prodQty:attrNum(prod,'已落实生产（可供给量）')??(prod?prod.demand:null),capacity:cap?attrNum(cap,'供应商周产能'):null,strategy:st?st.code:'未命中',strategyName:st?st.name:'',status:(gap||0)>0?'缺口预警':'正常',synthetic:false,nodeIndex:net.nodes.indexOf(order),code:order.code,typeLabel:'试产订单'});
    if(plant==='1100'){
     let x={week:'2026-W45',demand:180,stock:130,prodQty:60,gap:0};
     rows.push(Object.assign({uid:'trial-'+x.week,scene:'trial',sceneLabel:'试产计划',activity:(act&&(act.label||act.code))||'试产计划',plant:plant,material:mat,capacity:cap?attrNum(cap,'供应商周产能'):260,strategy:st?st.code:'未命中',strategyName:st?st.name:'',status:'正常',synthetic:true,nodeIndex:net.nodes.indexOf(order),code:'DEMO-TRIAL-'+plant+'-'+x.week,typeLabel:'试产订单'},x));
    }
   }
  });
  return rows;
 }
 function drawRoutes(s){
  routeRowsCache=buildRouteRows();routeMap={};routeRowsCache.forEach(r=>routeMap[r.uid]=r);
  if(struct){s.innerHTML='<div class="kgv5-note"><b>业务结构视图（类型层）不承载实例数据。</b> 线路图按“活动 / 试产场景 / 工厂”×“业务周”展示实例的需求、库存、缺口和策略命中；请点击顶部“实际数据（实例层）”查看多条路线总览。</div>';return}
  let all=routeRowsCache;
  let weeks=[...new Set(all.map(r=>r.week).filter(Boolean))].sort();
  let scenes=[];all.forEach(r=>{if(!scenes.some(x=>x[0]===r.scene))scenes.push([r.scene,r.sceneLabel])});
  let plants=[...new Set(all.map(r=>r.plant).filter(Boolean))];
  let pass=r=>(!rFilter.scene||r.scene===rFilter.scene)&&(!rFilter.plant||r.plant===rFilter.plant)&&(!rFilter.week||r.week===rFilter.week)&&(!rFilter.status||(rFilter.status==='gap'?r.gap>0:r.gap<=0));
  let rows=all.filter(pass),cols=rFilter.week?[rFilter.week]:weeks;
  let groups=[];rows.forEach(r=>{let key=r.scene+'|'+r.plant+'|'+r.material;let g=groups.find(x=>x.key===key);if(!g){g={key,sceneLabel:r.sceneLabel,plant:r.plant,material:r.material,cells:{}};groups.push(g)}g.cells[r.week]=r});
  let toolbar='<div class="kgv5-toolbar"><b>线路图 · 多条路线总览</b>'+
   '<label>场景 <select onchange="kgV5RouteFilter(\'scene\',this.value)">'+opt([['','全部场景']].concat(scenes),rFilter.scene)+'</select></label>'+
   '<label>工厂 <select onchange="kgV5RouteFilter(\'plant\',this.value)">'+opt([['','全部工厂']].concat(plants.map(x=>[x,x])),rFilter.plant)+'</select></label>'+
   '<label>周次 <select onchange="kgV5RouteFilter(\'week\',this.value)">'+opt([['','全部周次']].concat(weeks.map(x=>[x,x])),rFilter.week)+'</select></label>'+
   '<label>状态 <select onchange="kgV5RouteFilter(\'status\',this.value)">'+opt([['','全部状态'],['gap','仅缺口预警'],['ok','仅正常']],rFilter.status)+'</select></label>'+
   B('重置筛选','kgV5RouteFilter("reset","")','link')+
   '<span class="right sub">行 = 活动 / 试产场景 · 工厂 · 物料；列 = 业务周；点击单元格定位到关系图</span></div>';
  let head='<tr><th class="kgv5-rowhead">活动 / 试产场景 · 工厂 · 物料</th>'+cols.map(w=>'<th>'+esc(w)+'</th>').join('')+'</tr>';
  let body=groups.map(g=>'<tr><th class="kgv5-rowhead"><b>'+esc(g.sceneLabel)+'</b><small>工厂 '+esc(g.plant||'—')+' · '+esc(g.material)+'</small></th>'+cols.map(w=>{
   let r=g.cells[w];if(!r)return '<td class="kgv5-empty">—</td>';
   return '<td><button class="kgv5-cell '+(r.gap>0?'gap':'ok')+'" onclick="kgV5LocateRoute(\''+esc(r.uid)+'\')"><b>需求 '+esc(fmtNum(r.demand))+'</b><span>库存 '+esc(fmtNum(r.stock))+'　缺口 '+esc(fmtNum(r.gap))+'</span><span>策略 '+esc(r.strategy||'未命中')+(r.synthetic?' · 合成演示路线':'')+'</span>'+((r.prodQty!=null||r.capacity!=null)?'<small>计划 '+esc(fmtNum(r.prodQty))+' / 产能 '+esc(fmtNum(r.capacity))+'</small>':'')+'</button></td>';
  }).join('')+'</tr>').join('');
  let syn=rows.filter(r=>r.synthetic).length,real=rows.length-syn;
  s.innerHTML=toolbar+'<div class="kgv5-matrixwrap"><table class="kgv5-matrix">'+head+(body||'<tr><td class="empty" colspan="'+(cols.length+1)+'">当前筛选条件没有路线</td></tr>')+'</table></div>'+
   '<div class="kgv5-foot"><small>当前显示 '+rows.length+' 条路线（代表链 '+real+' 条'+(syn?' + 合成演示路线 '+syn+' 条（仅总览，不改动图谱实例）':'')+'）。默认关系图保留代表链；全量实例请看“明细表”。全部节点与数值均为模拟数据（合成样本）。</small></div>';
 }
 function tableRows(){
  let rows=net.nodes.map((n,i)=>({i,n}));
  rows=rows.filter(({n})=>{
   if(tFilter.scene&&n.chain!==tFilter.scene)return false;
   if(tFilter.type&&n.type!==tFilter.type)return false;
   if(tFilter.q){let q=tFilter.q.toLowerCase();let s=(n.code+' '+(n.label||'')+' '+n.type+' '+(n.attrs&&n.attrs['物料名称']||'')).toLowerCase();if(s.indexOf(q)<0)return false}
   return true;
  });
  let key=tSort.key,dir=tSort.dir;
  rows.sort((A,B)=>{
   let a=A.n,b=B.n,va,vb;
   if(key==='gap'){let ga=gapInfo(a),gb=gapInfo(b);va=ga.isGap?(ga.value||0):(ga.value!=null?ga.value-1000000:-1e12);vb=gb.isGap?(gb.value||0):(gb.value!=null?gb.value-1000000:-1e12)}
   else if(key==='demand'||key==='stock'||key==='capacity'){va=a[key];vb=b[key]}
   else if(key==='type'){va=a.type;vb=b.type}
   else if(key==='week'){va=a.week||'';vb=b.week||''}
   if(va==null)va=-1e12;if(vb==null)vb=-1e12;
   if(typeof va==='string')return dir*String(va).localeCompare(String(vb));
   return dir*(va-vb);
  });
  return rows;
 }
 function sortTh(label,key){
  let on=tSort.key===key,ar=on?(tSort.dir<0?' ↓':' ↑'):'';
  return '<th><button class="link kgv5-sort '+(on?'on':'')+'" onclick="kgV5Sort(\''+key+'\')">'+esc(label)+ar+'</button></th>';
 }
 function drawTable(s){
  let all=net.nodes.map((n,i)=>({i,n}));
  let scenes=[];all.forEach(({n})=>{if(n.chain&&!scenes.some(x=>x[0]===n.chain))scenes.push([n.chain,n.chain==='trial'?'试产计划':'双十一备料'])});
  let types=[...new Set(all.map(x=>x.n.type))];
  let rows=tableRows();
  let toolbar='<div class="kgv5-toolbar"><b>明细表 · 全量实例</b>'+
   '<label>场景 <select onchange="kgV5TableFilter(\'scene\',this.value)">'+opt([['','全部场景']].concat(scenes),tFilter.scene)+'</select></label>'+
   '<label>类型 <select onchange="kgV5TableFilter(\'type\',this.value)">'+opt([['','全部类型']].concat(types.map(x=>[x,x])),tFilter.type)+'</select></label>'+
   '<label>搜索 <input type="search" style="width:150px" value="'+esc(tFilter.q||'')+'" placeholder="编码 / 名称 / 类型" onchange="kgV5TableFilter(\'q\',this.value)"></label>'+
   B('缺口优先','kgV5Sort("gap",true)','soft tiny')+
   (picked.length?B('清空多选 ('+picked.length+')','kgV5ClearPick()','tiny'):'')+
   '<span class="right sub">共 '+rows.length+' / '+all.length+' 个实例 · 点击行定位关系图；复选框可多选汇总</span></div>';
  let head='<tr><th style="width:34px">选</th>'+sortTh('类型','type')+'<th>实例编码（完整）</th><th>工厂</th>'+sortTh('业务周','week')+sortTh('需求','demand')+sortTh('库存','stock')+sortTh('产能','capacity')+sortTh('缺口','gap')+'<th>状态</th><th>策略命中</th><th>操作</th></tr>';
  let body=rows.map(({i,n})=>{
   let gi=gapInfo(n),msx=strategiesForInstanceV3(n).map(x=>x.策略编号).join('、')||'—';
   let stc=(gi.isGap||/缺口/.test(String(n.status||'')))?'gap':(/低于|待/.test(String(n.status||''))?'warn':'ok');
   let pillCls=n.placeholder?'':(stc==='gap'?'amber':(stc==='ok'?'':'amber'));
   return '<tr class="'+(focus===i&&rel<0?'hot':'')+'" onclick="kgV5Locate('+i+')">'+
    '<td onclick="event.stopPropagation()"><input type="checkbox" '+(picked.includes(i)?'checked ':'')+'onchange="kgV5TablePick('+i+')"></td>'+
    '<td><span class="kgv5-typetag '+esc(n.chain||'')+'">'+esc(n.type)+'</span>'+(n.placeholder?' <small>占位</small>':'')+'</td>'+
    '<td><span class="kgv5-code" title="'+esc(n.code)+'">'+esc(n.code)+'</span></td>'+
    '<td>'+esc(n.plant||'—')+'</td><td>'+esc(n.week||'—')+'</td>'+
    '<td>'+esc(fmtNum(n.demand))+'</td><td>'+esc(fmtNum(n.stock))+'</td><td>'+esc(fmtNum(n.capacity))+'</td>'+
    '<td><span class="kgv5-gaptext '+(gi.isGap?'gap':'')+'">'+esc(gi.label)+' '+esc(fmtNum(gi.value))+'</span></td>'+
    '<td><span class="pill '+(n.placeholder?'':(stc==='gap'?'amber':''))+'">'+esc(n.status||'—')+'</span></td>'+
    '<td>'+esc(msx)+'</td>'+
    '<td class="ops" onclick="event.stopPropagation()"><button class="tiny" title="查看单条详情" onclick="kgV5TableDetail('+i+')">详情</button><button class="tiny soft" title="定位关系图" onclick="kgV5Locate('+i+')">定位</button></td></tr>';
  }).join('');
  s.innerHTML=toolbar+'<div class="kgv5-tablewrap"><table class="kgv5-table">'+head+(body||'<tr><td class="empty" colspan="12">当前筛选条件没有实例</td></tr>')+'</table></div>'+
   '<div class="kgv5-foot"><small>全量实例来自当前视图；需求 / 库存 / 产能 / 缺口均按实例字段展示，缺口口径见“缺口”列名称与右侧详情。所有数据为模拟数据（合成样本）。</small></div>';
 }
 draw=function(){
  if(!v3model())return _o.draw();
  let s=$('stage'),n=net.nodes;
  if(!n.length){s.innerHTML='<div class="empty">当前范围尚无可展示实例</div>';$('info').innerHTML='切换到业务结构查看定义';return}
  if(view===0)graph(s);
  else if(view===1)drawRoutes(s);
  else drawTable(s);
  inspect();
 };
 window.kgV5RouteFilter=function(k,v){if(k==='reset')rFilter={scene:'',plant:'',week:'',status:''};else rFilter[k]=v;draw()};
 window.kgV5TableFilter=function(k,v){tFilter[k]=v;draw()};
 window.kgV5Sort=function(k,forceGap){if(forceGap){tSort={key:'gap',dir:-1}}else if(tSort.key===k)tSort.dir*=-1;else tSort={key:k,dir:k==='gap'?-1:1};draw()};
 window.kgV5TablePick=function(i){picked=picked.includes(i)?picked.filter(j=>j!==i):picked.concat(i);multi=picked.length>0;focus=root=i;rel=-1;syncFilter(i);saveSel(i);draw()};
 window.kgV5TableDetail=function(i){view=2;focus=root=i;rel=-1;picked=[];multi=false;syncFilter(i);saveSel(i);draw();toast('查看单条详情 · '+codeTail(net.nodes[i].code))};
 window.kgV5Locate=function(i){view=0;root=focus=i;rel=-1;picked=[];multi=false;page=0;to='';syncFilter(i);saveSel(i);paint();toast('已定位到关系图 · '+codeTail(net.nodes[i].code))};
 window.kgV5LocateRoute=function(uid){let r=routeMap[uid];if(!r)return;let i=r.nodeIndex;if(i<0)i=firstValidIdx();view=0;root=focus=i;rel=-1;picked=[];multi=false;page=0;to='';syncFilter(i);saveSel(i);paint();toast('已定位到代表链节点 '+(r.typeLabel||'')+' · '+codeTail(r.code)+(r.synthetic?'（'+r.week+' 为合成演示路线）':''))};
 window.kgV5ShowOne=function(i){focus=root=i;rel=-1;picked=[];multi=false;syncFilter(i);saveSel(i);draw()};
 window.kgV5ClearPick=function(){picked=[];multi=false;draw()};

 /* ---------- 样式 ---------- */
 let st=document.createElement('style');st.textContent='.kgv3-legend{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;padding:8px 12px;margin:0 0 8px;border:1px solid #d9e3f2;border-radius:12px;background:#f8fbff;font-size:12px;color:#49658d;line-height:1.7}.kgv3-legend b{color:#1b3559}.kgv3-legend .lg{white-space:normal}.kgv3-legend i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:4px;vertical-align:-1px}.mcard{border:1px solid #dbe4f1;border-radius:10px;padding:8px 10px;margin:6px 0;background:#fbfdff;line-height:1.55}.mcard .line{display:flex;justify-content:space-between;gap:6px;align-items:center}.mcard small{color:#627a9b;word-break:break-word}';
 document.head.appendChild(st);
})();
