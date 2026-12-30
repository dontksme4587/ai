(()=>{
 const items=[['数据接入','/数据接入.html'],['数据对象管理','/数据对象管理.html'],['业务对象管理','/业务对象管理.html'],['指标模型管理','/模型目录.html#metric'],['业务模型管理','/模型目录.html#business']]
 const bar=document.querySelector('body>header>header,body>header')
 const icon=d=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>'
 const icons=['M4 6a8 3 0 1 0 16 0a8 3 0 1 0 -16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0','M4 4h16v16H4zM4 10h16M10 10v10','M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10','M4 20h16M6 16v-5M12 16V4M18 16V8','M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4']
 const small=matchMedia('(max-width:1020px)'),key='brain.v09.nav'
 let compact=small.matches||localStorage.getItem(key)==='small',fold=false
 const side=document.createElement('div')
 side.id='rail8'
 document.body.prepend(side)
 bar.className='nav8'
 function update(){
 const path=decodeURI(location.pathname),active=path.includes('自动建模')?7:path.includes('知识库')?8:path.includes('模型目录')&&/^#config(?:-(?:10|[0-9]))?$/.test(location.hash)?-1:path.includes('知识图谱')?location.hash==='#manage'?6:5:path.includes('模型目录')?location.hash==='#business'?4:3:path.includes('业务对象管理')?2:path.includes('数据对象管理')?1:0
 document.body.classList.toggle('mini8',compact)
 const action=compact?'展开导航':'收起导航'
 side.innerHTML='<button id="toggle8" aria-label="'+action+'" title="'+action+'" aria-expanded="'+!compact+'">'+icon('M4 6h16M4 12h16M4 18h16')+'<span>'+action+'</span></button><button id="group8" aria-controls="links8" aria-expanded="'+!fold+'">'+icon('M3 4h7v7H3zM14 13h7v7h-7zM7 11v5h7')+'业务建模<i>'+ (fold?'＋':'−')+'</i></button><nav aria-label="业务建模" id="links8" '+(fold?'hidden':'')+'>'+items.map(([name,url],i)=>'<a href="'+url+'" title="'+name+'" aria-label="'+name+'" '+(i===active?'aria-current="page"':'')+'>'+icon(icons[i])+'<span>'+name+'</span></a>').join('')+'</nav>'
 side.querySelector('#links8').insertAdjacentHTML('afterbegin','<a href="/自动建模.html" aria-label="AI 自动建模" title="AI 自动建模" '+(active===7?'aria-current="page"':'')+'>'+icon('M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z')+'<span>AI 自动建模</span></a>')
 side.querySelector('#group8').insertAdjacentHTML('beforebegin','<a id="config8" href="/模型目录.html#config" title="配置管理" aria-label="配置管理" '+(active===-1?'aria-current="page"':'')+'>'+icon('M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z')+'<span>配置管理</span></a>')
 side.querySelector('#group8').insertAdjacentHTML('beforebegin','<a id="knowledge8" target="_top" href="/#knowledge" title="知识库" aria-label="知识库" '+(active===8?'aria-current="page"':'')+'>'+icon('M4 5h16v14H4zM8 9h8M8 13h6M8 17h4')+'<span>知识库</span></a>')
 side.insertAdjacentHTML('beforeend','<button id="kgGroup">'+icon('M5 4h5v5H5zM14 15h5v5h-5zM8 9v8h6M10 7h7v8')+'知识图谱<i>−</i></button><nav id="kgLinks">'+['图谱浏览','图谱管理','知识图谱新菜单'].map((n,i)=>i<2?'<a href="/知识图谱.html#'+(i?'manage':'browse')+'" title="'+n+'" aria-label="'+n+'" '+(active===i+5?'aria-current="page"':'')+'>'+icon(i?'M4 5h16v14H4zM4 10h16M10 10v9':'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12l6-6M9 12l6 6')+'<span>'+n+'</span></a>':'<a href="/知识图谱新菜单.html" title="'+n+'" aria-label="'+n+'" '+(location.pathname.includes("知识图谱新菜单")?'aria-current="page"':'')+'>'+icon('M3 5h18v14H3zM3 10h18M9 10v9')+'<span>'+n+'</span></a>').join('')+'</nav>')
 side.querySelector('#kgGroup').onclick=e=>{let x=side.querySelector('#kgLinks');x.hidden=!x.hidden;e.currentTarget.querySelector('i').textContent=x.hidden?'＋':'−'}
 const newGraphMenu=location.pathname.includes('知识图谱新菜单')
 bar.innerHTML=active===-1?'<strong>配置管理</strong>':active===8?'<strong>知识库</strong>':'<span>'+(active===5||active===6||newGraphMenu?'知识图谱':'业务建模')+'</span><em>/</em><strong>'+(active===7?'AI 自动建模':active===6?'图谱管理':newGraphMenu?'知识图谱新菜单':active===5?'图谱浏览':items[active][0])+'</strong>'
 const kind=['table','data','business','metric','model','graph','graph','ai','knowledge'][active]
 if(kind)bar.insertAdjacentHTML('beforeend','<a href="/自动建模.html#'+kind+'" target="_blank" rel="noopener" style="margin-left:auto;font-size:13px">AI 创建依据</a>')
 side.querySelector('#toggle8').onclick=()=>{compact=!compact;fold=false;if(!small.matches)localStorage.setItem(key,compact?'small':'wide');update();document.querySelector('#toggle8').focus()}
 side.querySelector('#group8').onclick=()=>{fold=!fold;update();document.querySelector('#group8').focus()}
 }
 small.onchange=()=>{compact=small.matches||localStorage.getItem(key)==='small';fold=false;update()}
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&small.matches&&!compact){compact=true;fold=false;update()}})
 update();addEventListener('hashchange',()=>{if(small.matches)compact=true;fold=false;update()})
})()
window.visitObject9=function(biz,id,after){
 const d=document.createElement('dialog')
 d.id='maint9'
 d.innerHTML='<div><button>← 返回'+(window===top?'模型画布':'业务对象')+'</button><strong>'+(biz?'业务对象':'数据对象')+'维护</strong><small>保存并发布后，返回检查新版本</small></div><iframe title="维护对象"></iframe>'
 document.body.append(d)
 const frame=d.querySelector('iframe')
 frame.src=(biz?'/业务对象管理.html':'/数据对象管理.html')+'?maintain='+encodeURIComponent(id)
 async function back(){
 let win=frame.contentWindow
 if(win.document.querySelector('#maint9'))return BrainDialog.notice('请先返回上一级对象。')
 if(win.changed9?.()&&!await BrainDialog.ask('对象页可能有未保存的修改，仍要离开？'))return
 d.close();d.remove()
 try{await after()}catch(e){BrainDialog.notice('草稿仍保留。'+e.message)}
 }
 d.oncancel=e=>{e.preventDefault();back()}
 d.querySelector('button').onclick=back
 d.showModal()
}

