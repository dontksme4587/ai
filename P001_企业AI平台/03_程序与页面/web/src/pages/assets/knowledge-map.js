// 仅负责布局、选择、平移和缩放。内容关系和语义关系由各自调用方提供。
window.knowledgeMap=function(host,{clusters,links,select,edge,esc,focus}){
 host.replaceChildren()
 if(!clusters.length){
  const empty=document.createElement('div')
  empty.className='empty'
  empty.textContent='暂无可展示的节点'
  host.append(empty)
  return
 }
 const points=new Map(),width=490,height=360
 const cols=Math.min(clusters.length,Math.max(1,Math.floor(host.clientWidth/430)))
 const surface=document.createElement('div')
 surface.className='km-surface'
 const viewport=document.createElement('div')
 viewport.className='km-viewport'
 host.append(viewport)
 viewport.append(surface)
 const owners=new Map()
 for(const c of clusters)for(const s of c.main.systems||[])owners.set(s.id,s)
 const W=cols*width,perRow=Math.max(1,Math.floor(W/190)),top=owners.size?Math.ceil(owners.size/perRow)*72+24:0
 const H=top+Math.ceil(clusters.length/cols)*height
 surface.style.width=W+'px';surface.style.height=H+'px'
 const segment=(a,b)=>'M'+a.x+','+a.y+' L'+b.x+','+b.y
 let shapes=''
 function place(n,x,y,center=false){
  const btn=document.createElement('button')
  btn.className='km-dot '+(center?'km-main ':'')+(n.id===focus?'km-selected':'')
  btn.style.cssText='left:'+x+'px;top:'+y+'px;--dot:'+n.color
  btn.innerHTML='<span>'+esc(n.title)+'</span>'+(n.count?'<sup>📎 '+esc(n.count)+'</sup>':'')
  btn.title=n.tip||n.title
  btn.setAttribute('aria-label',n.title)
  btn.dataset.point=n.id
  btn.onclick=()=>select(n)
  points.set(n.id,{x,y,btn})
  surface.append(btn)
 }
 Array.from(owners.values()).forEach((s,i)=>{
  const count=Math.min(perRow,owners.size-Math.floor(i/perRow)*perRow)
  place({id:'system:'+s.id,title:s.name,owner:s,tip:'归属系统 · '+s.name,color:'#325ad0'},(i%perRow+.5)*W/count,38+72*Math.floor(i/perRow),true)
 })
 clusters.forEach(({main,children},i)=>{
  const x=(i%cols+.5)*width,y=top+(Math.floor(i/cols)+.5)*height
  for(const s of main.systems||[]){
   const origin=points.get('system:'+s.id)
   shapes+='<path d="'+segment(origin,{x,y})+'" stroke="#8aa9df" stroke-width="1.5" fill="none"/>'
  }
  shapes+='<ellipse cx="'+x+'" cy="'+y+'" rx="184" ry="146" fill="url(#kmMist)"/>'
  place(main,x,y,true)
  children.forEach((n,j)=>{
   const theta=2*Math.PI*j/children.length-Math.PI/2
   const px=x+159*Math.cos(theta),py=y+118*Math.sin(theta)
   shapes+='<path d="'+segment({x,y},{x:px,y:py})+'" stroke="#b6d9da"/>'
   place(n,px,py)
  })
 })
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('width',W);svg.setAttribute('height',H)
 svg.innerHTML='<defs><radialGradient id="kmMist"><stop stop-color="#cdf5f0" stop-opacity=".8"/><stop offset="1" stop-color="#d8f5ee" stop-opacity=".54"/></radialGradient><marker id="kmArrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6Z" fill="#7096ba"/></marker></defs>'+shapes
 surface.prepend(svg)
 const lanes=new Map()
 for(const l of links){
  const a=points.get(l.from),b=points.get(l.to)
  if(!a||!b)continue
  const key=[l.from,l.to].sort().join()
  const j=lanes.get(key)||0;lanes.set(key,j+1)
  const len=Math.hypot(b.x-a.x,b.y-a.y)||1
  const off=(j%2?1:-1)*(34+Math.floor(j/2)*35)
  const x=(a.x+b.x)/2+(b.y-a.y)/len*off,y=(a.y+b.y)/2-(b.x-a.x)/len*off
  const path=document.createElementNS(svg.namespaceURI,'path')
  const dx=b.x-x,dy=b.y-y,d=Math.max(1,Math.hypot(dx,dy))
  const stop=Math.min(d/2,Math.abs(dx)>Math.abs(dy)?67:28)
  path.setAttribute('d','M'+a.x+' '+a.y+' Q'+x+' '+y+' '+(b.x-stop*dx/d)+' '+(b.y-stop*dy/d))
  path.setAttribute('class',l.solid?'km-solid':'km-cross')
  if(!l.both)path.setAttribute('marker-end','url(#kmArrow)')
  path.onclick=()=>edge(l)
  svg.append(path)
  const btn=document.createElement('button')
  btn.className='km-link'
  btn.style.left=((a.x+2*x+b.x)/4)+'px'
  btn.style.top=((a.y+2*y+b.y)/4)+'px'
  btn.textContent=l.title;btn.title=l.tip||l.title
  btn.onclick=()=>edge(l);surface.append(btn)
 }
 let scale=Math.min(1,(host.clientWidth-4)/W)||1
 const controls=document.createElement('div')
 controls.className='km-zoom'
 controls.innerHTML='<button aria-label="缩小">−</button><button>适应</button><button aria-label="放大">＋</button>'
 host.append(controls)
 const size=()=>{surface.style.zoom=scale}
 size()
 ;[...controls.children].forEach((x,i)=>x.onclick=()=>{scale=i===1?Math.min(1,(host.clientWidth-4)/W):Math.min(3,Math.max(.35,scale*(i?1.2:1/1.2)));size()})
 let drag
 viewport.onpointerdown=e=>{
  if(e.target.closest('button,path')||e.button)return
  drag=[e.clientX+viewport.scrollLeft,e.clientY+viewport.scrollTop];viewport.setPointerCapture(e.pointerId)
 }
 viewport.onpointermove=e=>{if(drag){viewport.scrollLeft=drag[0]-e.clientX;viewport.scrollTop=drag[1]-e.clientY}}
 viewport.onlostpointercapture=()=>drag=null
}
