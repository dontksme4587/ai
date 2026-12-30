function browse10(r,lines){
 let local=!!(lines&&editable6&&r===draft),d=document.createElement('dialog')
 let candidates=r[15].bindings?[r]:models.filter(m=>m[2]===1&&m[15].bindings.some(b=>b.id===r[15].id||b.id===r[15].base))
 if(!candidates.length)return BrainDialog.notice('当前指标没有已发布的业务模型引用。')
 window.structure10=local?cp(r):null
 d.id='maint9';d.innerHTML='<div><button>← 返回模型</button><strong>图谱浏览</strong><select></select></div><iframe title="模型图谱"></iframe>'
 let sel=d.querySelector('select')
 candidates.forEach((m,i)=>sel.add(new Option(m[0]+' v'+m[8],i)))
 sel.disabled=candidates.length===1
 function close(){d.close();d.remove();window.structure10=null;window.accept10=null}
 sel.onchange=()=>{
 let m=candidates[sel.value]
 d.querySelector('iframe').src='/知识图谱.html?model='+encodeURIComponent(local?'local':m[15].id)+(lines?'&lines=1':'')+'#browse'
 window.accept10=c=>{if(!r[15].bindings)return BrainDialog.notice('请从业务模型进入维护取数链路。');adopt10(c,m,local,close)}
 }
 d.oncancel=e=>{e.preventDefault();close()};d.querySelector('button').onclick=close
 document.body.append(d);sel.onchange();d.showModal()
}
async function adopt10(c,m,local,close){
 if(!m||(!local&&c.model!==m[15].id)||local&&c.model!=='local'||!c.steps.length||c.steps.some((s,i)=>{let e=m[9].edges[s.index];return !e||e.a!==s.a||e.b!==s.b||e.label!==s.label||c.steps[i-1]&&c.steps[i-1].b!==s.a}))return BrainDialog.notice('线路与当前模型版本不一致，请返回核对。')
 if(!await BrainDialog.ask('将「'+c.name+'」带入'+(local?'当前':'新')+'草稿，替换取数路径并重新验证？不会自动保存或发布。'))return
 close();if(!local)studio(m,true)
 M.route=c.steps.map(s=>s.index);M.path=c.name;M.dir='正向';M.branch=c.branch;M.loop=c.loop;M.checked=false;M.bindings.forEach(x=>x.state='待试算');dirty=true;show(1,'已带入结构链路，请核对并重新验证。')
}
function prepare10(r){
 let f=document.createElement('iframe'),n=document.createElement('span'),id=r[15].id
 n.textContent=' · 正在准备图谱…';$('note').append(n);f.hidden=true
 f.onload=async()=>{try{n.textContent=' · '+await f.contentWindow.ready10}catch{n.textContent=' · 图谱准备失败'}finally{f.remove();let b=document.createElement('button');b.textContent='查看准备结果';b.onclick=()=>browse10(r,false);n.append(b)}}
 f.src='/知识图谱.html?model='+encodeURIComponent(id)+'#manage';document.body.append(f)
}
if(new URLSearchParams(location.search).has('chain')){
 const c=JSON.parse(sessionStorage.getItem('kgDraft')||'null')
 if(c){sessionStorage.removeItem('kgDraft');window.addEventListener('load',()=>adopt10(c,models.find(r=>r[15].id===c.model),false,()=>history.replaceState(null,'','/模型目录.html#business')))}
}
