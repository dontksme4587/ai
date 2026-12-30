(() => {
  const app = document.getElementById('graph-app')
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  const state = { models: [], current: null, nodes: [], edges: [], view: 'general', selected: null, query: '', types: new Set(), sample: null, layout: '力导向布局', nodeSize: 28, edgeWidth: 2, zoom: 1 }
  const views = [['general','常规视图'],['relation','关系视图'],['timeline','时序视图'],['table','表格视图']]
  const button = (text, action, cls='') => `<button type="button" class="${cls}" data-action="${action}">${esc(text)}</button>`
  const modelLabel = m => `${m.name} · v${m.version}`
  const cleanModel = m => {
    const row = m.row || []
    const graph = row[9] || {nodes:[], edges:[]}
    const id = row[15]?.id || m.id
    return { id, version: Number(row[8] || m.version || 1), name: row[0] || m.name || '未命名模型', scene: row[15]?.scene || '默认场景', pathId: m.path_id || '', graph, checks: m.checks || [], quality: m.quality || {}, impact: m.impact || [] }
  }
  const nodeSource = n => {
    const exact = window.__catalog?.data?.find(d => `${d.name} · v${d.v} · ${d.id}` === n.name)
    return exact || null
  }
  function rebuild() {
    const graph = state.current?.graph || {nodes:[],edges:[]}
    state.nodes = (graph.nodes || []).map((n, i) => ({...n, i, sourceInfo: nodeSource(n)}))
    state.edges = (graph.edges || []).map((e, i) => ({...e, i, from: Number(e.a), to: Number(e.b), label: e.label || e.predicate || `关系 ${i+1}`})).filter(e => state.nodes[e.from] && state.nodes[e.to])
    if (!state.selected || !state.nodes.some(n => n.i === state.selected)) state.selected = state.nodes[0]?.i ?? null
  }
  function filteredNodes() {
    const q = state.query.trim().toLowerCase()
    return state.nodes.filter(n => (!state.types.size || state.types.has(n.type || '未分类')) && (!q || `${n.name} ${n.type || ''}`.toLowerCase().includes(q)))
  }
  function render() {
    if (!state.current) { app.innerHTML = '<div class="kg-empty">没有可用于实例图谱的已发布业务模型。</div>'; return }
    const types = [...new Set(state.nodes.map(n => n.type || '未分类'))]
    for (const type of [...state.types]) if (!types.includes(type)) state.types.delete(type)
    const tabs = views.map(([id, label]) => `<button type="button" class="kg-tab ${state.view===id?'active':''}" data-view="${id}">${label}</button>`).join('')
    app.innerHTML = `<div class="kg-head"><div><div class="crumb">知识图谱 / 新菜单</div><div class="kg-title"><h1>知识图谱</h1><span class="pill">业务模型应用能力</span><span class="status">已发布模型</span></div><p>基于业务模型浏览实例和关系网络，保留模型版本、映射和来源依据。</p></div><div class="kg-actions">${button('查看依据','evidence','soft')}${button('查看实例','sample','primary')}</div></div>
      <section class="kg-toolbar"><label>业务模型<select id="model-select">${state.models.map((m,i)=>`<option value="${i}" ${m.id===state.current.id&&m.version===state.current.version?'selected':''}>${esc(modelLabel(m))}</option>`).join('')}</select></label><span class="model-meta">场景 ${esc(state.current.scene)} · 路径 ${esc(state.current.pathId || '未生成')}</span><div class="kg-tabs">${tabs}</div></section>
      <section class="kg-layout"><aside class="kg-sidebar"><h2>对象类型</h2><div class="type-list">${types.map(type=>`<label><input type="checkbox" data-type="${esc(type)}" ${state.types.has(type)?'checked':''}> ${esc(type)} <small>${state.nodes.filter(n=>(n.type||'未分类')===type).length}</small></label>`).join('') || '<span class="muted">当前模型没有节点</span>'}</div><label class="search-label">筛选对象<input id="node-search" type="search" value="${esc(state.query)}" placeholder="输入对象名称或编码"></label><div class="stat-list"><div>节点 <b>${state.nodes.length}</b></div><div>关系 <b>${state.edges.length}</b></div><div>版本 <b>v${state.current.version}</b></div></div></aside><section class="kg-main">${renderView()}</section><aside class="kg-detail" id="detail"></aside></section><div id="kg-toast" role="status"></div>`
    bind()
    renderDetail()
  }
  function renderView() {
    if (state.view === 'table') return renderTable()
    if (state.view === 'timeline') return renderTimeline()
    if (state.view === 'relation') return `<div class="view-shell"><div class="view-tools"><span>关系视图</span><label>布局<select id="layout-select"><option ${state.layout==='力导向布局'?'selected':''}>力导向布局</option><option ${state.layout==='层级布局'?'selected':''}>层级布局</option></select></label><label>节点大小<input id="node-size" type="range" min="18" max="42" value="${state.nodeSize}"></label><label>连线宽度<input id="edge-width" type="range" min="1" max="5" value="${state.edgeWidth}"></label></div>${renderSvg(true)}</div>`
    return `<div class="view-shell"><div class="view-tools"><span>常规视图</span>${button('适应画布','fit','soft')}${button('缩小','zoom-out','soft')}${button('放大','zoom-in','soft')}</div>${renderSvg(false)}</div>`
  }
  function renderSvg(relationMode) {
    const nodes = filteredNodes(), nodeById = new Map(nodes.map(n => [n.i,n])), W=900, H=560, cx=W/2, cy=H/2, radius=Math.max(120, Math.min(230, nodes.length*42))
    const positions = new Map(nodes.map((n,i) => state.layout==='层级布局' ? [n.i,[120+(i%4)*220,120+Math.floor(i/4)*150]] : [n.i,[cx + Math.cos((i/Math.max(nodes.length,1))*Math.PI*2-Math.PI/2)*radius, cy + Math.sin((i/Math.max(nodes.length,1))*Math.PI*2-Math.PI/2)*radius]]))
    const visibleEdges = state.edges.filter(e => nodeById.has(e.from) && nodeById.has(e.to))
    const edgeHtml = visibleEdges.map(e => { const a=positions.get(e.from), b=positions.get(e.to), mid=[(a[0]+b[0])/2,(a[1]+b[1])/2]; return `<g class="kg-edge ${state.selected===e.from||state.selected===e.to?'related':''}" data-edge="${e.i}"><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" style="stroke-width:${state.edgeWidth}px" marker-end="url(#kg-arrow)"></line><text x="${mid[0]}" y="${mid[1]-6}" text-anchor="middle">${esc(e.label)}</text></g>` }).join('')
    const nodeHtml = nodes.map(n => { const [x,y]=positions.get(n.i), active=state.selected===n.i, type=n.type||'业务对象'; return `<g class="kg-node ${active?'selected':''}" data-node="${n.i}" transform="translate(${x} ${y})"><circle r="${relationMode?state.nodeSize:24}"></circle><text y="-${relationMode?state.nodeSize+10:38}" text-anchor="middle" class="node-type">${esc(type)}</text><text y="5" text-anchor="middle">${esc(n.name.length>16?n.name.slice(0,15)+'…':n.name)}</text></g>` }).join('')
    return `<div class="kg-canvas"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="业务模型关系图"><defs><marker id="kg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z"></path></marker></defs><g transform="translate(${W*(1-state.zoom)/2} ${H*(1-state.zoom)/2}) scale(${state.zoom})">${edgeHtml}${nodeHtml}</g></svg><div class="legend"><span><i class="dot object"></i>对象</span><span><i class="dot relation"></i>关系</span><span>节点 ${nodes.length} · 关系 ${visibleEdges.length}</span></div></div>`
  }
  function renderTable() {
    const rows = state.edges.filter(e => !state.query || `${state.nodes[e.from]?.name} ${e.label} ${state.nodes[e.to]?.name}`.toLowerCase().includes(state.query.toLowerCase())).map(e => `<tr data-edge="${e.i}"><td>${esc(state.nodes[e.from]?.name)}</td><td>${esc(state.nodes[e.from]?.type || '业务对象')}</td><td>${esc(e.label)}</td><td>${esc(state.nodes[e.to]?.name)}</td><td>${esc(state.nodes[e.to]?.type || '业务对象')}</td><td>v${state.current.version}</td></tr>`).join('')
    return `<div class="table-shell"><div class="view-tools"><span>表格视图</span><span class="muted">主体、主体概念、谓词/关系、客体、客体概念</span></div><table><thead><tr><th>主体</th><th>主体概念</th><th>谓词/关系</th><th>客体</th><th>客体概念</th><th>版本</th></tr></thead><tbody>${rows || `<tr><td colspan="6" class="empty-cell">当前模型没有关系记录</td></tr>`}</tbody></table></div>`
  }
  function renderTimeline() {
    const timeFields = state.nodes.flatMap(n => (n.sourceInfo?.fields || []).filter(f => /date|time|日期|时间/i.test(`${f.field} ${f.name}`)).map(f => `${n.name}.${f.field}`))
    if (!timeFields.length) return `<div class="timeline-empty"><h2>时序视图</h2><p>当前已发布业务模型没有可用的时间字段，无法形成时序关系。</p><small>系统不会为缺少时间依据的对象生成默认时间。</small></div>`
    return `<div class="timeline-empty"><h2>时序视图</h2><p>已发现 ${timeFields.length} 个可作为时序依据的字段。</p><div class="timeline-fields">${timeFields.map(x=>`<span>${esc(x)}</span>`).join('')}</div><small>实例时间线需要用户主动查看实例后读取真实数据。</small></div>`
  }
  function renderDetail() {
    const detail = document.getElementById('detail'); if (!detail) return
    const node = state.nodes.find(n=>n.i===state.selected)
    if (!node) { detail.innerHTML='<div class="kg-empty">选择节点或关系查看详情。</div>'; return }
    const outgoing=state.edges.filter(e=>e.from===node.i), incoming=state.edges.filter(e=>e.to===node.i), src=node.sourceInfo
    detail.innerHTML=`<div class="detail-head"><span class="pill">${esc(node.type||'业务对象')}</span><h2>${esc(node.name)}</h2></div><dl><div><dt>来源</dt><dd>${esc(src?.source || '由业务模型定义')}</dd></div><div><dt>对象版本</dt><dd>v${state.current.version}</dd></div><div><dt>属性数</dt><dd>${src?.cols?.length ?? '未提供'}</dd></div><div><dt>出向关系</dt><dd>${outgoing.length}</dd></div><div><dt>入向关系</dt><dd>${incoming.length}</dd></div></dl><h3>关系</h3>${[...outgoing.map(e=>`→ ${state.nodes[e.to]?.name} · ${e.label}`),...incoming.map(e=>`← ${state.nodes[e.from]?.name} · ${e.label}`)].map(x=>`<p class="detail-relation">${esc(x)}</p>`).join('') || '<p class="muted">暂无关系</p>'}<button type="button" class="soft" data-action="evidence">查看来源和模型依据</button>`
  }
  function evidence() { const c=state.current; const checks=(c.checks||[]).map(x=>`${x.rule || ''} · ${x.actual || ''}`).join('\n') || '暂无结构校验记录'; showToast(`模型 ${modelLabel(c)}\n路径 ${c.pathId || '未生成'}\n校验\n${checks}`) }
  async function sample() { showToast('正在按业务模型整体关联关系读取临时实例…'); try { const r=await fetch('/api/graph/instances',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model_id:state.current.id,version:state.current.version,path_id:state.current.pathId})}); const body=await r.json(); if(!r.ok) throw Error(body.error?.message || '实例读取失败'); state.sample=body; showToast(`实例取样完成，结果仅供核验，未写入平台。返回 ${body.rows?.length ?? body.row_count ?? 0} 行。`) } catch(e) { showToast(`实例取样未完成：${e.message}`) } }
  function showToast(text) { const el=document.getElementById('kg-toast'); if(!el) return; el.textContent=text; el.classList.add('show'); clearTimeout(showToast.timer); showToast.timer=setTimeout(()=>el.classList.remove('show'),5000) }
  function bind() {
    document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>{state.view=el.dataset.view;render()})
    document.querySelectorAll('[data-type]').forEach(el=>el.onchange=()=>{el.checked?state.types.add(el.dataset.type):state.types.delete(el.dataset.type);render()})
    document.querySelectorAll('[data-node]').forEach(el=>el.onclick=()=>{state.selected=Number(el.dataset.node);renderDetail()})
    document.querySelectorAll('[data-edge]').forEach(el=>el.onclick=()=>{const e=state.edges.find(x=>x.i===Number(el.dataset.edge));if(e){state.selected=e.from;renderDetail()}})
    document.querySelectorAll('[data-action="evidence"]').forEach(el=>el.onclick=evidence)
    document.querySelectorAll('[data-action="sample"]').forEach(el=>el.onclick=sample)
    document.querySelectorAll('[data-action="fit"]').forEach(el=>el.onclick=()=>{state.zoom=1;render()})
    document.querySelectorAll('[data-action="zoom-in"]').forEach(el=>el.onclick=()=>{state.zoom=Math.min(1.8,state.zoom+.15);render()})
    document.querySelectorAll('[data-action="zoom-out"]').forEach(el=>el.onclick=()=>{state.zoom=Math.max(.7,state.zoom-.15);render()})
    const layout=document.getElementById('layout-select'); if(layout) layout.onchange=()=>{state.layout=layout.value;render()}
    const nodeSize=document.getElementById('node-size'); if(nodeSize) nodeSize.oninput=()=>{state.nodeSize=Number(nodeSize.value);render()}
    const edgeWidth=document.getElementById('edge-width'); if(edgeWidth) edgeWidth.oninput=()=>{state.edgeWidth=Number(edgeWidth.value);render()}
    const select=document.getElementById('model-select'); if(select) select.onchange=()=>{state.current=state.models[Number(select.value)];state.types.clear();state.query='';rebuild();render()}
    const search=document.getElementById('node-search'); if(search) search.oninput=()=>{state.query=search.value;render()}
  }
  async function init() { try { window.__catalog=await (await fetch('/api/graph/catalog',{cache:'no-store'})).json(); state.models=(window.__catalog.models||[]).map(cleanModel).filter(m=>m.graph.nodes?.length); state.current=state.models[0] || null; rebuild(); render() } catch(e) { app.innerHTML=`<div class="kg-empty">图谱读取失败：${esc(e.message)}</div>` } }
  init()
})()

