let full9=false,closed9=false,history9=[],future9=[],baseline9=null
function snap9(){return cp({g:G,route:M.route,selected})}
function record9(){
 let next=snap9()
 if(baseline9&&JSON.stringify([baseline9.g,baseline9.route])!==JSON.stringify([G,M.route])){
 history9.push(baseline9);if(history9.length>80)history9.shift();future9=[]
 }
 baseline9=next;buttons9()
}
function undo9(re){
 let a=re?future9:history9;if(!a.length)return
 ;(re?history9:future9).push(snap9())
 let q=a.pop();G=draft[9]=q.g;M.route=q.route;selected=q.selected;baseline9=snap9()
 delete views.edit;closed9=false;change()
}
function buttons9(){
 if($('undo9')){$('undo9').disabled=!history9.length;$('redo9').disabled=!future9.length}
 document.querySelectorAll('#pane [onclick^="back7("]').forEach(b=>b.disabled=!(b.getAttribute('onclick').includes('true')?redo7:undo7).length)
}
function bar9(r){
 if(r!==draft||!((modeB&&tab===0)||(!modeB&&tab===1)))return btn('放大画布','expand6(this)')+'<select aria-label="定位节点" onchange="locate6(this.selectedIndex-1)"><option disabled hidden selected>定位节点</option>'+r[9].nodes.map(n=>'<option>'+E(n.name)+'</option>').join('')+'</select>'
 return btn('自动布局','layout9()')+(modeB?'<button id="undo9" onclick="undo9(false)">撤销</button><button id="redo9" onclick="undo9(true)">重做</button>':'')+btn('目录','index9()')+'<button id="fold9" onclick="closed9=!closed9;sync9()">收起侧栏</button><button id="wide9" onclick="full9=!full9;sync9()">全屏</button>'
}
function sync9(){
 let a=document.querySelector('#pane .work');if(!a||!$('wide9'))return
 a.classList.toggle('focus9',full9);a.classList.toggle('fold9',closed9);$('wide9').textContent=full9?'退出全屏':'全屏';$('fold9').textContent=closed9?'展开侧栏':'收起侧栏';buttons9()
}
function open9(){closed9=false;sync9()}
function head9(){return '<button class="link back9" onclick="index9()">‹ 画布目录</button>'}
function index9(){
 let el=$('inspect');if(!el)return
 open9();selected=null;pending=null;linkStart=null
 let list=(name,rows)=>rows.length?'<h4>'+name+' · '+rows.length+'</h4>'+rows.join(''):''
 el.innerHTML='<h3>画布目录</h3><input type="search" placeholder="搜索节点、关系或指标" oninput="find9(this)">'+
 list(modeB?'业务对象':'计算节点',G.nodes.map((n,i)=>btn(n.name,'locate6('+i+')','entry9')))+
 list(modeB?'业务关系':'计算连接',G.edges.map((e,i)=>btn(G.nodes[e.a].name+' · '+e.label+' → '+G.nodes[e.b].name,'edge9('+i+')','entry9')))+
 list('绑定指标',(M.bindings||[]).map((x,i)=>btn(x.name+' v'+x.v,'badge9('+i+')','entry9')))+small('选择一项定位并查看详情')
 redraw()
}
function find9(e){let a;for(let x of $('inspect').children){if(x.tagName==='H4'){a=x;a.hidden=true}else if(x.classList.contains('entry9')){x.hidden=!x.textContent.toLowerCase().includes(e.value.trim().toLowerCase());if(!x.hidden)a.hidden=false}}}
function edge9(i){let e=G.edges[i],a=G.nodes[e.a],b=G.nodes[e.b];selected='e'+i;pan=[(a.x+b.x)/2-box3[0],(a.y+b.y)/2-box3[1]];zoom=Math.max(.15,Math.min(box3[2]/(Math.abs(a.x-b.x)+260),box3[3]/(Math.abs(a.y-b.y)+180)));redraw();inspector()}
function badge9(i){layerOn=true;layerId=M.bindings[i].id;focusB=i;let c=document.querySelector('#net6 input[type=checkbox]');if(c)c.checked=true;fit();let x=M.bindings[i],r=metric6(x);$('inspect').innerHTML=head9()+'<h3>'+E(x.name)+'</h3>'+hint(E(x.title+' · v'+x.v+' · '+x.state))+small(r?E(r[5]):'指标版本不可用')+btn('查看绑定','show(2)')}
function info9(n){
 let a=G.nodes.indexOf(n),rel=G.edges.filter(e=>e.a===a||e.b===a)
 let refs=M.bindings.filter(x=>{let c=metric6(x)?.[15].cfg;return c&&deps7(c).some(id=>published8[id]?maps8(n.name,id,c):db7[id]?.[0]===n.name)})
 return '<h4>本模型内的影响</h4>'+small(rel.length+' 条关系 · '+refs.length+' 个关联指标')+rel.map(e=>btn(e.label+' · '+G.nodes[e.a===a?e.b:e.a].name,'edge9('+G.edges.indexOf(e)+')','entry9')).join('')+refs.map(x=>btn(x.name,'badge9('+M.bindings.indexOf(x)+')','entry9')).join('')
}
function layout9(){
 if(!G.nodes.length)return;if(!modeB&&M.buffer!=null)return err7('请先应用或取消公式')
 let ranks=G.nodes.map(()=>0),left=new Set(G.nodes.keys())
 while(left.size){
 let ids=[...left].filter(i=>!G.edges.some(e=>e.b===i&&left.has(e.a)))
 if(!ids.length)ids=[[...left][0]]
 for(let i of ids){left.delete(i);for(let e of G.edges)if(e.a===i&&left.has(e.b))ranks[e.b]=Math.max(ranks[e.b],ranks[i]+1)}
 }
 let h=Math.max(...ranks)===0?Math.ceil(Math.sqrt(ranks.length)):0
 let c=modeB||M.graphMode==='biz'?null:cp(M.cfg)
 G.nodes.forEach((n,i)=>{let k=ranks[i],row=ranks.slice(0,i).filter(v=>v===k).length
 n.x=120+265*(h?i%h:k);n.y=125+138*(h?Math.floor(i/h):row-(ranks.filter(v=>v===k).length-1)/2)
 if(c)Object.assign(c.nodes[i]||(c.out={}),{x:n.x,y:n.y})})
 if(modeB){dirty=true;record9();fit();if($('msg'))$('msg').textContent='布局已整理 · 待保存'}else if(M.graphMode==='biz'){dirty=true;fit();if($('msg'))$('msg').textContent='布局已整理 · 待保存'}else commit7(c,'布局已整理')
}
function port9(board){
 let b=$('plus62');if(!b)return
 b.title='拖到目标节点，或点击后选择目标';b.style.touchAction='none'
 b.onpointerdown=e=>{
 if(e.button!==0)return
 let x=e.clientX,y=e.clientY,line=null,from=selected
 b.setPointerCapture(e.pointerId)
 b.onpointermove=m=>{
 let dx=m.clientX-x,dy=m.clientY-y
 if(!line&&Math.hypot(dx,dy)<5)return
 if(!line){line=document.createElement('div');line.className='wire9';board.append(line)}
 let r=board.getBoundingClientRect()
 Object.assign(line.style,{left:x-r.left+'px',top:y-r.top+'px',width:Math.hypot(dx,dy)+'px',transform:'rotate('+Math.atan2(dy,dx)+'rad)'})
 }
 b.onpointercancel=()=>{line?.remove();b.onpointermove=null}
 b.onpointerup=u=>{
 b.onpointermove=null;if(!line)return
 line.remove();b.onclick=null
 let target=document.elementFromPoint(u.clientX,u.clientY)?.closest('[data-n]')
 if(!target||!board.contains(target)||+target.dataset.n===from){redraw();return}
 open9()
 if(modeB){linkStart=from;connect(+target.dataset.n)}
 else{start7(from);act7(()=>wire7(+target.dataset.n))}
 }
 }
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&full9&&!pending&&linkStart===null&&$('wide9')&&!$('maint9')){e.preventDefault();full9=false;sync9()}},true)

function maintain9(ids){
 let html=ids.map(i=>{
 let n=G.nodes[i],o=modeB?bizEntry8(n.name):published8[M.cfg.nodes[i]?.id]
 if(!o)return ''
 return btn('维护'+(modeB?'业务':'数据')+'对象 · '+o.name,'visit9('+i+')','link')
 }).join('')
 return html?'<div class="visit9">'+small('缺少属性？维护后返回当前画布。')+html+'</div>':small('当前节点未关联可维护的本站对象，请先从对象库选择。')
}
function visit9(i){
 let old=modeB?bizEntry8(G.nodes[i].name):published8[M.cfg.nodes[i]?.id]
 visitObject9(modeB,old.id,async()=>{
 let data
 try{let r=await fetch('/catalog9.json',{cache:'no-store'});if(!r.ok)throw 0;data=await r.json()}catch(e){throw Error('读取发布目录失败，当前沿用旧快照')}
 let list=(data[modeB?'biz':'data']||[]).filter(x=>x.id===old.id);let o=list.find(x=>x.active!==false)||list.sort((a,b)=>b.v-a.v)[0]
 if(!o||o.active===false){alert('对象最新版本已停用或读取失败，请核对。原草稿保留。');return}
 if(o.v===old.v){$('msg').textContent='已返回 · 发布版本未变';return}
 let added=o.cols.filter(f=>!old.cols.includes(f)),gone=old.cols.filter(f=>!o.cols.includes(f))
 if(!confirm(o.name+' · v'+old.v+' → v'+o.v+'\n新增属性：'+(added.join('、')||'无')+'\n移除属性：'+(gone.join('、')||'无')+'\n将新版本用于当前草稿？采用后需重新验证。取消将保留原引用。'))return
 let name=o.name+' · v'+o.v+' · '+o.id
 if(modeB){
 let prev=G.nodes[i].name
 if(!project8.biz.some(x=>x.id===o.id&&x.v===o.v))project8.biz.push(o);if(!biz8.includes(name))biz8.push(name);attrs[name]=o.cols
 G.nodes.forEach(n=>{if(n.name===prev)n.name=name})
 G.edges.forEach(e=>{if(e.mid===prev)e.mid=name;e.keys.forEach(pair=>{if(!fields(G.nodes[e.a]).includes(pair[0]))pair[0]='';if(!fields(G.nodes[e.b]).includes(pair[1]))pair[1]=''})})
 change()
 }else{
 let c=cp(M.cfg),id='src_'+o.id.replaceAll('-','_')+'_v'+o.v
 if(c.nodes.some(n=>n.id===id))return alert('新版本已在图中，请手工调整引用')
 published8[id]=o
 let sch=Object.fromEntries(o.cols.map((f,j)=>{let vs=o.rows.map(r=>r[j]).filter(x=>x!=null&&x!==''),str=vs.map(x=>String(x).trim()),numeric=vs.length&&str.every(x=>x!==''&&Number.isFinite(Number(x))),isDate=vs.length&&str.every(x=>/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$|^(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])$/.test(x));return [f,numeric?'数值':isDate?'日期':'维度']}))
 db7[id]=[name,sch,o.rows]
 c.nodes[i].id=id
 c.nodes.forEach(n=>n.args?.forEach((a,j)=>{if(a&&a[0]===i&&!o.cols.includes(a[1]))n.args[j]=null}))
 M.custom=null;M.expect=null;commit7(c)
 }
 $('msg').textContent='已采用 v'+o.v+' · 请核对并重新验证'
 })
}

