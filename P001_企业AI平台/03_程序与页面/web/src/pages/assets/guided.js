(()=>{
'use strict'
const $=id=>document.getElementById(id)
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const links={table:'/数据接入.html',data:'/数据对象管理.html',business:'/业务对象管理.html',metric:'/模型目录.html#metric',model:'/模型目录.html#business',graph:'/知识图谱.html#manage'}
const options=(list,val)=>list.map(([v,s])=>'<option value="'+esc(v)+'" '+(v===val?'selected':'')+'>'+esc(s)+'</option>').join('')
const btn=(cmd,label,id='')=>'<button data-cmd="'+cmd+'" data-id="'+esc(id)+'">'+esc(label)+'</button>'
const check=ok=>ok?'checked':''
const notice=s=>BrainDialog.notice(s)
const empty=()=>({direction:'forward',items:{},rev:0,skips:{},goal:'',source:'',domain:'',method:'人工整理',evidence:null})
let baseline=null,remarks=[]
let C,P=empty(),out={},fixed=false,older=false,open=new Set(),busy=false,stop=false,model=false,log=[],samples=[]
const reverse=()=>P.direction==='reverse', rows=()=>Object.values(P.items),group=k=>rows().filter(x=>x.kind===k)
const asset=i=>C.assets.find(a=>a.pin===i.pin)
const relevant=k=>C.assets.filter(a=>(!k||a.kind===k)&&(!a.source||a.source===P.source)&&(!a.domain||a.domain===P.domain))
const source=()=>C.sources.find(s=>s.id===P.source)
const ids=()=>P.ready||[]
const parentNames=i=>i.deps.map(x=>P.items[x]?.name||'待选择').join(' + ')
const lines=v=>Object.entries(v||{}).map(([k,x])=>C.labels[k]+' · '+(x||'待明确')).join('\n')
async function api(action,data={},url='/api/brain/guided'){
 const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data})})
 const j=await r.json()
 if(!r.ok)throw Error(j.error?.message||j.message||'请求失败')
 return j
}
function safe(fn){return async e=>{try{await fn(e)}catch(err){await notice(err.message)}}}
function modal(title,html,action,accept){
 $('title').textContent=title;$('content').innerHTML=html
 $('foot').innerHTML=action?'<button id="ok" class="primary">'+esc(action)+'</button>':''
 if(action)$('ok').onclick=safe(async e=>{
  let b=e.target;b.disabled=true
  try{await accept()}finally{b.disabled=false}
 })
 if(!$('panel').open)$('panel').showModal()
 $('panel').scrollTop=0
}
function close(){$('panel').close()}
$('close').onclick=close
function context(){
 $('src').innerHTML=options([['','选择来源'],...C.sources.map(x=>[x.id,x.name])],P.source)
 $('domain').innerHTML=options([['','选择业务域'],...C.domains.map(x=>[x,x])],P.domain)
 $('goal').value=P.goal;$('goal').maxLength=C.maxGoal
 $('scope').textContent=reverse()?'仅生成临时缺口清单，请在离开前导出。':'只整理元数据。确认清单后，执行才会创建并启用资产。'
 $('forward').setAttribute('aria-pressed',!reverse());$('reverse').setAttribute('aria-pressed',reverse())
}
function invalidate(uid,seen=new Set()){
 if(seen.has(uid))return
 seen.add(uid)
 let i=P.items[uid]
 if(i.confirmed||out[uid])i.stale=true
 delete out[uid];i.confirmed=false;i.checks=[]
 rows().filter(x=>x.deps.includes(uid)).forEach(x=>invalidate(x.id,seen))
}
$('src').onchange=$('domain').onchange=()=>{
 if(P.source!==$('src').value){delete P.knowledge;rows().forEach(i=>delete i.ddic)}
 P.source=$('src').value;P.domain=$('domain').value
 rows().forEach(x=>invalidate(x.id));render()
}
$('goal').oninput=()=>{P.goal=$('goal').value}
function newItem(kind,name='',match=null){
 const i={id:crypto.randomUUID(),name,kind,selected:!P.skips[kind],deps:[],pin:match?.pin||'',values:{},checks:[],note:'',reason:'',confirmed:false}
 for(let k of C.fields[kind])i.values[k]=''
 P.items[i.id]=i
 return i
}
function ruleFor(main,other){
 const hits=(P.knowledge||[]).filter(k=>{
  const first=k.relation_spec?.pairs?.[0]
  return first&&first[0].split('.')[0]===main&&first[1].split('.')[0]===other
 })
 if(hits.length!==1)return null
 const {join,cardinality,pairs}=hits[0].relation_spec
 return [other,join,cardinality,pairs.map(pair=>pair.map(x=>x.split('.')[1]).join('=')).join('&')].join('|')
}
function suggest(i){
 if(i.pin||i.bind)return
 let a=i.deps.map(x=>{
  let d=P.items[x],known=asset(d)||out[x]?.asset
  if(known)return known
  if(d.kind==='table'&&d.ddic)return {name:d.name,keys:d.ddic.keys,fields:d.ddic.fields}
  if(d.kind==='data')return {grain:d.values.grain,keys:d.values.keys.split(',').map(pair=>{
   const [tab,key]=pair.split('.'),t=d.deps.map(id=>P.items[id]).find(t=>t.name===tab)
   return t&&(asset(t)||t.ddic)?.fields?.[key]
  }).filter(Boolean)}
 }).filter(Boolean),v=i.values
 if(i.kind==='data'){
  v.filter='全部';v.joins=i.deps.length<=1?'无':''
  if(a.length&&a.length===i.deps.length){
   let keys=a[0].keys.map(k=>a[0].name+'.'+k),rules=[]
   for(let t of a.slice(1)){
    const same=t.keys.filter(k=>k in a[0].fields)
    const pinned=ruleFor(a[0].name,t.name)
    if(pinned)rules.push(pinned)
    else if(same.length)rules.push([t.name,'INNER',same.length===t.keys.length?'N:1':'1:N',same.map(k=>k+'='+k).join('&')].join('|'))
    keys.push(...t.keys.filter(k=>!same.includes(k)).map(k=>t.name+'.'+k))
   }
   v.joins=a.length===1?'无':rules.join('\n');v.keys=keys.join(',')
   v.grain=keys.length?'每个 '+keys.join(' + ')+' 一条':''
  }
 }
 if(i.kind==='business'){
  v.merge='按同名属性合并'
  if(a[0]){v.keys=a[0].keys.join(',');v.grain=a[0].grain||a[0].keys.join(' + ')}
 }
 if(i.kind==='metric'){
  let d=a.find(x=>x.kind==='data')
  Object.assign(v,{filter:'全部',dim:'无',formula:/条目数|条数|计数|行数/.test(P.goal)?'记录数':'',attribute:d?.keys.at(-1)||'',basis:'全期间，非金额'})
 }
 if(i.kind==='model'){v.filter='全部';v.relations=i.deps.length<=1?'无':'';v.path=i.name}
 if(i.kind==='graph')v.scope='完整模型'
}
function useItem(k,name,match){
 return group(k).find(x=>x.name===name&&!x.bind)||newItem(k,name,match)
}
function incorporate(text,trace,knowledge,validation={}){
 let result
 try{result=JSON.parse(text.trim().replace(/^\x60{3}(json)?\s*/i,'').replace(/\s*\x60{3}$/,''))}
 catch{throw Error('模型未返回可解析的清单，未修改现有内容。')}
 if(!Array.isArray(result.items)||result.items.some(x=>!Object.hasOwn(C.stages,x?.kind)||typeof x.name!=='string'||!Array.isArray(x.inputs)||!x.values||typeof x.values!=='object'))throw Error('模型清单不符合字段契约，未执行任何动作。')
 for(const x of result.items){
  if(x.kind==='table'&&source()?.kind==='SAP')x.name=x.name.trim().toUpperCase()
  if(x.kind==='data'&&source()?.kind==='SAP')x.inputs=x.inputs.map(t=>String(t).trim().toUpperCase())
 }
 if(source()?.kind==='SAP'){
  const tables=knowledge.filter(e=>e.kind==='sap_table')
  const aliases=new Map()
  for(const e of tables){
   for(const label of [e.technical_name,e.preferred_name,...e.aliases]){
    const key=label.trim().toUpperCase()
    aliases.set(key,aliases.has(key)&&aliases.get(key)!==e.technical_name?null:e.technical_name)
   }
  }
  const resolve=s=>{if(aliases.get(s)===null)throw Error('知识库中“'+s+'”对应多张表，请明确技术名称。');return aliases.get(s)||s}
  for(const x of result.items){
   if(x.kind==='table')x.name=resolve(x.name)
   if(x.kind==='data')x.inputs=x.inputs.map(resolve)
  }
  const proposed=result.items.filter(x=>x.kind==='table')
  if(tables.length&&proposed.length&&!proposed.some(x=>tables.some(e=>e.technical_name===x.name))){
   throw Error('模型建议与已发布的源表目录不一致，未写入清单。请核对 '+tables.map(e=>e.technical_name).join('、'))
  }
  for(const x of proposed){
   const basis=tables.find(e=>e.technical_name===x.name)
   x.reason=(basis?'知识库 '+basis.preferred_name+' · v'+basis.version_no:'模型候选，未匹配知识库')+' · 须核验源字典。'+(x.reason||'')
  }
 }
 P.knowledge=knowledge.map(({id,version_no,kind,preferred_name,technical_name,aliases,definition,relation_spec,evidence,origin})=>({id,version_no,kind,preferred_name,technical_name,aliases,definition,relation_spec,evidence,origin}))
 P.evidence={trace,model:currentModelName(),source:P.source,domain:P.domain,goal:P.goal,
  knowledge_versions:(validation.knowledge_versions||knowledge.map(x=>[x.id,x.version_no])).map(x=>({id:x[0],version:x[1]})),
  grounded_tables:validation.grounded_tables||[],unverified_tables:validation.unverified_tables||[],
  generated_at:new Date().toISOString()}
 const pairs=result.items.map(x=>[x,useItem(x.kind,x.name,relevant(x.kind).find(a=>a.name===x.name))])
 for(let [x,i] of pairs){
  const proposal=Object.fromEntries(C.fields[i.kind].map(k=>[k,typeof x.values[k]==='string'?x.values[k]:'']))
  if(x.kind==='data'&&x.inputs.length>1){
   const rules=x.inputs.slice(1).map(t=>ruleFor(x.inputs[0],t))
   if(rules.every(Boolean)){
    proposal.joins=rules.join('\n')
    x.reason='按已发布知识填入关联建议，请核对粒度及字段。'+(x.reason||'')
   }
  }
  if(i.confirmed&&JSON.stringify(proposal)!==JSON.stringify(i.proposal))invalidate(i.id)
  i.reason=String(x.reason||'模型建议，待核实');i.proposal=proposal
  if(!i.manual&&!i.pin){
   let deps=C.parents[i.kind].flatMap(k=>x.inputs.flatMap(name=>group(k).filter(t=>t.name===name).map(t=>t.id)))
   if(JSON.stringify(i.deps)!==JSON.stringify(deps))invalidate(i.id)
   i.deps=deps;i.values={...proposal}
  }
 }
 P.question=String(result.question||'');P.method='大模型建议 · '+trace;afterAnalysis()
}
function afterAnalysis(){open=new Set(rows().filter(i=>!i.confirmed).map(i=>i.kind));render()}
async function analyze(){
 const current=await fetch('/api/brain/assist',{cache:'no-store'})
 if(!current.ok)throw Error('未读到模型配置。')
 const config=await current.json()
 model=config.enabled&&config.has_key
 $('connection').textContent=model?'已启用 · '+config.model:'模型未连接 · 可手工添加清单项'
 if(!P.goal.trim())throw Error('请先描述希望完成的建设内容。')
 if(!model)throw Error('模型未启用或本机缺少密钥。请先打开“模型配置”并启用模型。需求已保留，也可手工添加清单项。')
 const owner=P,original=P.goal
 const kind=source()?.kind
 const instruction=kind?'来源类型为 '+kind+'。请按需求推荐技术表名和字段，候选源表请逐张列为 table 项，后续按源端字典核实。':''
 const body={purpose:'guided',source:P.source,pins:[],goal:original+(instruction?'\n'+instruction:''),reverse:reverse()}
 if(body.goal.length>C.maxGoal)body.goal=original
 const url='/api/brain/assist'
 const preview=await api('preview',body,url)
 if(P!==owner||original!==P.goal||body.source!==P.source||kind!==source()?.kind||fixed)return
 const payload=JSON.parse(preview.payload)
 const knowledge=JSON.parse(payload.messages.at(-1).content).knowledge
 const evidenceFiles=[...new Set(knowledge.flatMap(e=>[e.origin,...(Array.isArray(e.evidence)?e.evidence:[])].map(x=>typeof x==='string'?x:(x?.file_name||x?.filename||x?.source_file||'')).filter(Boolean)))]
 const basis=knowledge.length?knowledge.map(e=>'<li>'+esc(e.preferred_name+' · v'+e.version_no+' · '+e.technical_name+' · '+e.definition)+(evidenceFiles.length?'<br><small>来源资料：'+esc(evidenceFiles.join('、'))+'</small>':'')+(e.relation_spec?.pairs?.length?'<br><small>'+esc([e.relation_spec.join,e.relation_spec.cardinality,e.relation_spec.grain,...e.relation_spec.pairs.map(p=>p.join(' = '))].join(' · '))+'</small>':'')+'</li>').join(''):'<li>未命中已发布知识，模型建议须核对源字典。</li>'
 const step=(n,title,state,result,evidence,open=false)=>'<details class="guided-step '+state+'" '+(open?'open':'')+'><summary><span class="step-dot">'+(state==='done'?'✓':n)+'</span><b>'+esc(title)+'</b><span class="step-state">'+(state==='done'?'已完成':'待执行')+'</span></summary><div class="step-result">'+result+'<span class="evidence-tip" tabindex="0" role="button" aria-label="查看'+esc(title)+'依据">查看依据<div class="evidence-pop" role="dialog">'+evidence+'</div></span></div></details>'
 const steps=step(1,'来源与上下文识别','done','<p>来源类型：<b>'+esc(kind||'未指定')+'</b> · 数据来源：<b>'+esc(source()?.name||P.source||'未指定')+'</b> · 业务域：<b>'+esc(P.domain||'未指定')+'</b></p>'+(evidenceFiles.length?'<p>来源资料：<b>'+esc(evidenceFiles.join('、'))+'</b></p>':'<p>来源资料：<b>当前来源配置未绑定资料文件</b></p>'),'<b>证据链</b>\n当前任务选择 → 来源目录 → 来源类型判定为 '+esc(kind||'未指定')+'\n来源资料 → '+esc(evidenceFiles.join('、')||'未绑定资料文件')+'\n业务域只作为当前任务上下文，不作为知识结论发送给模型。',true)+
  step(2,'已发布知识检索','done','<p>命中 <b>'+knowledge.length+'</b> 条已发布知识依据</p><ul>'+basis+'</ul>','<b>证据链</b>\n用户需求：'+esc(original)+'\n→ 检索模块：AI 自动建模\n→ 过滤条件：已发布、非待审核、来源系统匹配\n→ 返回知识条目及其版本、技术名称、定义和关联依据。')+
  step(3,'知识依据校验','done','<p>知识条目版本、技术名称和发送范围已完成校验。</p>','<b>证据链</b>\n知识条目 ID/版本 → 技术名称与标准名称映射 → SAP 来源类型校验 → 发送内容限额校验\n冲突或待审核条目不会进入本次模型请求。')+
  step(4,'发送范围校验','done','<p>只发送需求和已发布知识元数据，不发送业务域、已有资产清单或实例数据。</p>','<b>证据链</b>\n待发送内容 → 需求文本 + 知识条目元数据 + 关系依据\n明确排除 → 凭据、交易明细、实例数据、已有资产清单。')+
  step(5,'大模型解析','pending','<p>等待用户确认后调用 '+esc(payload.model)+'，返回结构化建设清单。</p>','<b>后续证据链</b>\n模型原文 → JSON 契约校验 → 技术表名/字段校验 → 知识依据匹配 → 建设清单\n模型只负责理解和组织清单，不是知识权威源。')
 modal('确认发送需求','<p>发送至 '+esc(payload.model)+' · '+esc(new URL(preview.url).host)+'</p><div class="guided-steps">'+steps+'</div><details><summary>查看完整请求</summary><pre>'+esc(preview.url+'\n'+JSON.stringify(payload,null,2))+'</pre></details>','确认发送并分析',async()=>{
  $('close').disabled=true;$('panel').oncancel=e=>e.preventDefault()
  $('ok').textContent='正在调用模型…'
  try{
   const r=await api('send',{...body,confirmed:true,digest:preview.digest},url)
   if(P!==owner)return
   try{incorporate(r.text,r.trace,knowledge,r.validation||{})}catch(e){throw Error(e.message+' 调用追踪号 '+r.trace)}
   close()
  }finally{
   $('close').disabled=false;$('panel').oncancel=null
   if($('ok'))$('ok').textContent='确认发送并分析'
  }
 })
 bindEvidenceCards()
}
function bindEvidenceCards(){
 if(window.__guidedEvidenceCleanup)window.__guidedEvidenceCleanup()
 const tips=[...document.querySelectorAll('.evidence-tip')]
 const close=()=>tips.forEach(x=>x.classList.remove('is-open'))
 const onOutside=e=>{if(!e.target.closest('.evidence-tip'))close()}
 const onKey=e=>{if(e.key==='Escape')close()}
 tips.forEach(t=>t.addEventListener('pointerenter',()=>t.classList.add('is-open')))
 tips.forEach(t=>t.addEventListener('click',e=>{e.stopPropagation();t.classList.add('is-open')}))
 document.addEventListener('pointerdown',onOutside)
 document.addEventListener('keydown',onKey)
 window.__guidedEvidenceCleanup=()=>{document.removeEventListener('pointerdown',onOutside);document.removeEventListener('keydown',onKey);tips.forEach(t=>t.classList.remove('is-open'))}
}
function currentModelName(){return document.getElementById('connection')?.textContent?.replace(/^已启用 · /,'')||'未记录'}
function showEvidence(){
 const e=P.evidence
 if(!e){modal('AI创建依据','<p>当前清单没有AI分析依据。可能是手工创建，或尚未完成AI分析。</p>');return}
 const refs=(P.knowledge||[]).filter(k=>(e.knowledge_versions||[]).some(v=>v.id===k.id&&Number(v.version)===Number(k.version_no)))
 const renderItems=rowsList=>rowsList.map(i=>'<li><b>'+esc(i.name||'待命名')+'</b> · '+esc(C.stages[i.kind]||i.kind)+'<br><small>输入：'+esc(i.deps.map(d=>P.items[d]?.name).filter(Boolean).join('、')||'无')+'；建议：'+esc(i.reason||'见任务项建议')+'</small></li>').join('')
 const html='<p><b>结论：</b>本清单由大模型生成，但其表名候选经过已发布知识条目与源端校验。大模型不是知识权威源。</p>'+
  '<h3>1. 用户需求</h3><pre>'+esc(e.goal||P.goal)+'</pre>'+
  '<h3>2. 运行上下文</h3><p>来源：'+esc(e.source||P.source||'未指定')+' · 业务域：'+esc(e.domain||P.domain||'未指定')+' · 模型：'+esc(e.model||'未记录')+' · 追踪号：'+esc(e.trace||'未记录')+'</p>'+
  '<h3>3. 已发布知识依据</h3>'+(refs.length?'<ul>'+refs.map(k=>'<li><a target="_blank" rel="noopener" href="/知识库.html?history='+encodeURIComponent('entries/'+k.id+'/versions/'+k.version_no)+'">'+esc((k.preferred_name||k.technical_name)+' · '+k.technical_name+' · v'+k.version_no)+'</a>'+(k.definition?'<br><small>'+esc(k.definition)+'</small>':'')+((Array.isArray(k.evidence)&&k.evidence.length)?'<br><small>来源资料：'+esc(k.evidence.map(x=>typeof x==='string'?x:(x.file_name||x.filename||x.source_file||'')).filter(Boolean).join('、'))+'</small>':'')+'</li>').join('')+'</ul>':'<p>未命中已发布知识条目。</p>')+
  '<h3>4. 映射与校验</h3><p>知识条目 → 技术表 → 建设清单</p><p>已由知识依据命中：'+esc((e.grounded_tables||[]).join('、')||'无')+'；未核实：'+esc((e.unverified_tables||[]).join('、')||'无')+'</p>'+ 
  '<h3>5. 生成的建设项</h3><ul>'+renderItems(rows())+'</ul>'+ 
  '<p><small>生成时间：'+esc(e.generated_at||'未记录')+'。该依据随清单版本保存，可在历史清单中复核。</small></p>'
 modal('AI创建依据',html)
}
$('ai').onclick=safe(analyze)
$('append').onclick=safe(()=>{
 let s=$('more').value.trim()
 if(!s)return
 if((P.goal+'\n'+s).length>C.maxGoal)throw Error('需求过长，请精简后再补充。')
 P.goal+='\n'+s;$('goal').value=P.goal;$('more').value=''
 return analyze()
})

function summary(i){
 let x=i.reference||asset(i)
 if(i.pin)return '复用 '+(x?'v'+x.v+' · '+(x.keys?.join(' + ')||x.detail||x.name):'版本待核对')
 if(i.bind)return '发布绑定新版本'
 return lines(i.proposal||i.values).split('\n').slice(0,2).join(' · ')||'待明确'
}
function status(i){
 const r=out[i.id]
 if(!i.selected)return '用户跳过'
 if(i.kind==='table'&&!i.pin&&!i.ddic&&!r&&source()?.kind==='SAP')return '待核实源字典'
 if(r)return ({done:r.note&&r.note!=='已复用'?'⚠ 已生效，待验证':i.pin?'✓ 已复用':i.kind==='graph'?'✓ 已核验':'✓ 已启用',failed:'✕ 失败',wait:'等待上游',running:'待核查',stale:'需重算',ready:'待执行',busy:'执行中'})[r.state]
 return i.stale?'需重新确认':i.confirmed?'已确认':i.name?'待确认':'待明确需求'
}
function delta(){return differences(baseline,P)}
function differences(base,next){
 if(!base)return []
 const changed=[]
 const describe=(p,i)=>({名称:i.name,处理方式:i.pin?'复用 '+i.pin:i.bind?'绑定指标':'建设',选中:i.selected?'是':'否',确认:i.confirmed?'已确认':'待确认',组成:i.deps.map(x=>p.items[x]?.name).join('、'),批注:i.note,...i.values})
 for(let k of ['source','domain','goal'])if(next[k]!==base[k])changed.push(({source:'来源',domain:'业务域',goal:'需求'})[k]+'　'+base[k]+' → '+next[k])
 for(let uid of new Set([...Object.keys(base.items),...Object.keys(next.items)])){
  let before=base.items[uid],after=next.items[uid]
  if(!before||!after){changed.push((before?'移除　':'新增　')+(before||after).name);continue}
  let a=describe(base,before),b=describe(next,after)
  for(let key of new Set([...Object.keys(a),...Object.keys(b)]))if(a[key]!==b[key])changed.push(after.name+' · '+(C.labels[key]||key)+'　'+(a[key]||'未填')+' → '+(b[key]||'未填'))
  if(a.组成===b.组成&&JSON.stringify(before.deps)!==JSON.stringify(after.deps))changed.push(after.name+' · 上游任务标识已变化')
  if(after.stale&&!before.stale)changed.push(after.name+' · 需重新确认')
 }
 for(const stage of Object.keys(C.stages)){
  if(Boolean(base.skips?.[stage])!==Boolean(next.skips?.[stage]))changed.push(C.stages[stage]+(next.skips?.[stage]?' · 跳过':' · 恢复'))
 }
 const pins=p=>(p.knowledge||[]).map(k=>k.id+'@'+k.version_no).sort().join('、')
 if(pins(base)!==pins(next))changed.push('知识依据　'+(pins(base)||'无')+' → '+(pins(next)||'无'))
 return changed
}
function render(){
 let active=rows().filter(x=>x.selected),ok=active.filter(x=>x.confirmed),done=active.filter(x=>out[x.id]?.state==='done')
 $('version').textContent=(fixed?'确认版 v'+P.rev: P.rev?'修订中 · 基于 v'+P.rev:'讨论稿')+' · '+P.method
 $('origin').textContent=P.task?'建设清单 · '+(P.sourceName||P.source||'来源未记录'):'独立资产建设'
 let workLinks=$('work-links')
 if(!workLinks){workLinks=document.createElement('p');workLinks.id='work-links';$('goal').after(workLinks)}
 workLinks.textContent='清单用于补建资产，不会启动业务任务。已有资产可直接使用，跨页仅带入已保存的清单版本。 '
 for(const [title,path] of [['立即查询','/policy.html'],['查看流程','/flow.html'],['配置定时任务','/auto.html']]){
  const a=document.createElement('a');a.textContent=title;a.href=path+(P.task&&P.rev?'?'+new URLSearchParams({task:P.task,rev:P.rev}):'');a.target='_blank';a.rel='noopener';workLinks.append(a,'　')
 }
 $('origin').classList.toggle('linked',Boolean(P.task))
 $('heading').textContent=reverse()?'缺口与推荐清单':'建设清单'
 $('count').textContent='已确认 '+ok.length+' / '+active.length+' 项'+(fixed&&!reverse()?'　已完成 '+done.length+' 项':'')
 for(let id of ['goal','src','domain','forward','reverse','ai'])$(id).disabled=fixed
 for(let id of ['more','append','freeze'])$(id).hidden=fixed
 $('revise').hidden=!fixed||older
 $('run').hidden=reverse()||!fixed||older||ids().every(x=>out[x]?.state==='done')
 $('retry').hidden=$('run').hidden||!ids().some(x=>out[x]?.state==='failed')
 $('audit').hidden=!fixed||reverse()
 $('evidence').hidden=!P.evidence
 $('freeze').disabled=!ok.length
 let g='描述当前确定的内容，也可以展开任一环节手工添加。',action=''
 let next=['table','data','business','model','metric','graph'].flatMap(group).filter(i=>i.selected&&!i.confirmed)
 let n=next.find(i=>i.deps.every(x=>P.items[x]?.confirmed))||next[0]
 const bad=rows().find(i=>['failed','stale','running'].includes(out[i.id]?.state))
 if(busy){g='正在执行已确认任务，停止后不会派发下一项。';action=btn('stop','停止后续执行')}
 else if(fixed){
  g=reverse()?'反向清单仅供人工建设，请导出后再离开。':older?'历史版本只读，实际执行以原回执为准。':bad?bad.name+' · '+out[bad.id].note:done.length===ids().length?'已完成本次授权范围。':'已锁定 '+ids().length+' 项，执行时按依赖顺序逐项发布。'
  if(bad&&!older)action=btn('repair','修订本项',bad.id)+(model?btn('fixai','AI 建议修复',bad.id):'')
 }else if(n){
  let missing=n.deps.find(id=>!P.items[id]?.selected)
  g=missing?'上游已跳过，请改用有效版本或调整组成。':P.question||('请核对'+C.stages[n.kind]+'「'+(n.name||'名称待补充')+'」的'+(n.pin?'复用版本。':'组成和口径。'))
  action=btn('edit','现在核对',n.id)+btn('skip','暂不建设',n.id)
 }else if(P.question&&!ok.length)g=P.question
 else if(ok.length)g='可先确认这 '+ok.length+' 项，其余环节以后再补。'
 $('guide').innerHTML='<strong>✦ 建模引导</strong><span class="grow">'+esc(g)+'</span>'+action
 let changes=delta()
 $('list').innerHTML=(changes.length?'<details class="stage"><summary>相对 v'+P.rev+' 的修改 · '+changes.length+' 项</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(changes.join('\n'))+'</pre></details>':'')+Object.entries(C.stages).map(([k,label],index)=>{
  const list=group(k),sel=list.filter(x=>x.selected),expanded=open.has(k)
  let txt=!list.length?'待明确需求':!sel.length?'用户跳过':sel.filter(x=>fixed&&!reverse()?out[x.id]?.state==='done':x.confirmed).length+' / '+sel.length+(fixed&&!reverse()?' 已完成':' 已确认')
  const body=list.map(i=>{
   let r=out[i.id],val=i.pin?summary(i):i.bind?parentNames(i):Object.values(i.values).filter(Boolean).join(' · ')
   let flags=r?.note&&r.note!=='已复用'?'<small>'+esc(r.note)+'</small>':''
   let action=btn('edit',fixed?'查看':'核对',i.id)
   if(!older&&fixed&&r?.state==='running')action+=btn('recover','核查',i.id)
   if(!older&&fixed&&['failed','ready'].includes(r?.state))action+=btn('execute',r.state==='failed'?'重试':'执行',i.id)
   if(!fixed)action+=btn('remove','移除',i.id)
   return '<div class="grid"><div><label><input type="checkbox" data-item="'+i.id+'" '+check(i.selected)+(fixed?' disabled':'')+'> <b>'+esc(i.name||'待命名')+'</b></label><small>'+esc(i.pin?'复用':i.bind?'绑定新版本':reverse()?'建议补建':k==='graph'?'核验图谱':'创建并启用')+'</small></div><div>'+esc(summary(i).slice(0,110))+'</div><div>'+esc(i.confirmed?val.slice(0,120):'待核对')+'<small>'+esc(parentNames(i))+'</small></div><div class="'+(r?.state==='done'&&flags?'warn':r?.state||'warn')+'">'+esc(status(i))+flags+'</div><div>'+action+'</div></div>'
  }).join('')
  return '<div class="stage"><div class="line"><input type="checkbox" aria-label="'+label+'" data-stage="'+k+'" '+check(sel.length)+(fixed?' disabled':'')+'><button class="expand" data-cmd="expand" data-id="'+k+'" aria-expanded="'+expanded+'">'+(expanded?'▾':'▸')+' 0'+(index+1)+'　'+label+'</button><small class="grow">'+txt+'</small>'+(!fixed?btn('add','＋ 添加',k)+(k==='model'?btn('bind','＋ 绑定指标'):''):'')+'</div>'+(expanded?(k==='graph'?'<small>图谱按已发布模型自动投影。跳过本项只跳过本次路径核验。</small>':'')+(body?'<div class="grid head"><span>建设内容 / 方式</span><span>AI 建议 / 规则依据</span><span>用户确认值 / 组成</span><span>状态</span><span>操作</span></div>'+body:'<p>需求尚未明确，可先跳过。</p>'):'')+'</div>'
 }).join('')
 for(let id of ['list','dock','reset','history','pdf','audit'])$(id).inert=busy
}
function detail(i){
 let x=i.reference||asset(i),r=out[i.id]
 return [C.stages[i.kind]+' · '+(i.name||'待命名')+'　'+status(i),summary(i),
 '组成　'+(parentNames(i)||'—'),i.reason||'',i.proposal?'建议值\n'+lines(i.proposal):'',i.pin?('依据版本　'+i.pin+'\n'+(Array.isArray(x?.fields)?x.fields.join('、'):Object.entries(x?.fields||{}).map(([k,v])=>k+' '+v).join('、'))):lines(i.values),
 '注释　'+(i.note||'—'),r?.note,...remarks.filter(x=>x.uid===i.id).map(x=>x.stamp+' · '+x.actor+' · '+x.note),r?.asset?'成果　'+r.asset.id+' · v'+r.asset.v:'',r?.op?'操作号　'+r.op:''].filter(Boolean).join('\n')
}
const tips={fields:'填写技术名，逗号分隔。可先只读字段目录。',keys:'数据对象填 表名.字段名，业务对象填属性名称，组合键用逗号分隔。',joins:'单表填无。多表按组成顺序每行 关联表|INNER 或 LEFT|基数|主字段=关联字段，复合条件用 & 连接。',relations:'单对象填无。多对象每行 关系名称|基数|起点属性=终点属性。',filter:'当前自动执行支持全部记录，其他条件请人工处理。',basis:'全期间，非金额 或 全期间，按原字段值。其他口径请人工处理。',formula:'记录数、非空数、去重数、求和、平均。',dim:'无分组填无，否则填属性名称。'}
function edit(uid){
 const original=P.items[uid],i=structuredClone(original)
 if(fixed){
  const canNote=!reverse()
  modal('确认依据','<pre>'+esc(detail(i))+'</pre><a href="'+links[i.kind]+'" target="_blank" rel="noopener">打开对应管理页 ↗</a>'+
   (canNote?'<label>追加批注（保留原清单）<textarea id="remark" maxlength="'+C.maxGoal+'"></textarea></label>':''),canNote?'追加批注':'',async()=>{
    const r=await request('remark',{uid,text:$('remark').value})
    remarks=r.remarks;edit(uid)
   })
  return
 }
 function draw(){
  const choices=relevant(i.kind),ref=asset(i),parents=i.bind?['model','metric']:C.parents[i.kind]
  const picks=parents.map(k=>{
   let list=group(k).filter(t=>(!t.bind||i.kind==='graph')&&t.selected)
   return '<b>'+C.stages[k]+'</b>'+(!list.length?'<p class="warn">请先在清单添加'+C.stages[k]+'</p>':list.map(t=>'<label><input name="dep" type="checkbox" value="'+t.id+'" '+check(i.deps.includes(t.id))+'> '+esc(t.name||'待命名')+(t.confirmed?' · 已确认':' · 待确认')+'</label>').join(''))
  }).join('')
  let box=i.bind?'<p class="warn">沿用基础模型名称与路径。绑定试算后发布新版本，原版本会被替代。</p>':'<label>处理方式<select id="ref">'+options([['','新建'],...choices.map(x=>[x.pin,'复用 '+x.name+' · v'+x.v])],i.pin)+'</select></label>'
  box+='<label>名称<input type="text" id="itemName" value="'+esc(i.name)+'" '+(i.pin?'readonly':'')+'></label>'
  if(i.pin)box+='<div class="box">'+esc(ref?detail({...i,reference:ref}):'版本已变化，请重新选择。')+'</div>'
  else{
   if(parents.length)box+='<p>组成 · 选择顺序决定主表或起点，第一项为主。</p>'+picks+'<div class="box">已选　'+esc(parentNames(i))+'</div>'+(!i.bind?'<button id="suggest">按组成更新建议</button>':'')
   if(i.kind==='table'&&!reverse())box+='<button id="dictionary">读取字段目录</button><div id="dict" class="box"></div>'
   if(i.kind==='data'&&i.deps.length&&source()?.kind==='SAP'&&!reverse())box+='<button id="reviewJoin">用 SAP 字典核对主键与关联</button><div id="joinEvidence" aria-live="polite"></div>'
   if(P.knowledge?.length)box+='<details><summary>建模时提供的知识依据</summary>'+P.knowledge.map(k=>'<p><a target="_blank" rel="noopener" href="/知识库.html?history='+encodeURIComponent('entries/'+k.id+'/versions/'+k.version_no)+'">'+esc(k.preferred_name+' · '+k.technical_name+' · v'+k.version_no)+' ↗</a> '+esc(k.relation_spec?.grain||'')+'</p>').join('')+'</details>'
   if(i.reason||i.proposal)box+='<details><summary>建议与依据</summary><pre>'+esc((i.reason||'')+'\n'+lines(i.proposal))+'</pre></details>'
   for(let [k,v] of Object.entries(i.values)){
    box+='<div class="risk"><b>'+C.labels[k]+'</b> <small>'+esc(tips[k]||'')+'</small><textarea data-value="'+k+'" rows="'+(['joins','fields','relations'].includes(k)?2:1)+'">'+esc(v)+'</textarea><label><input type="checkbox" data-check="'+k+'" '+check(i.checks.includes(k))+'> 已核对此项</label></div>'
   }
  }
  box+='<label>任务注释<input id="memo" type="text" value="'+esc(i.note)+'"></label><button id="keep">仅保存调整</button>'
  modal('核对'+C.stages[i.kind],box,'确认本项',()=>save(true))
  $('itemName').oninput=e=>{i.name=e.target.value;delete i.ddic;if($('dict')){i.checks=[];i.values.fields='';$('dict').textContent='';document.querySelector('[data-value=fields]').value='';document.querySelector('[data-check=fields]').checked=false}}
  $('memo').oninput=e=>i.note=e.target.value
  $('keep').onclick=safe(()=>save(false))
  if($('ref'))$('ref').onchange=e=>{i.pin=e.target.value;i.name=asset(i)?.name||'';i.deps=[];i.checks=[];delete i.reference;draw()}
  if($('suggest'))$('suggest').onclick=()=>{suggest(i);i.proposal={...i.values};i.checks=[];draw()}
  for(let el of document.querySelectorAll('[name=dep]'))el.onchange=()=>{
   i.deps=el.checked?[...i.deps,el.value]:i.deps.filter(x=>x!==el.value);i.checks=[]
   if(i.bind){i.deps.sort((a,b)=>Number(P.items[a].kind==='metric')-Number(P.items[b].kind==='metric'));i.name=P.items[i.deps[0]]?.name||''}
   draw()
  }
  for(let el of document.querySelectorAll('[data-value]'))el.oninput=()=>{
   let k=el.dataset.value
   i.values[k]=el.value.trim();i.checks=i.checks.filter(x=>x!==k)
   document.querySelector('[data-check="'+k+'"]').checked=false
  }
  for(let el of document.querySelectorAll('[data-check]'))el.onchange=()=>{
   i.checks=i.checks.filter(x=>x!==el.dataset.check);if(el.checked)i.checks.push(el.dataset.check)
  }
  if($('reviewJoin'))$('reviewJoin').onclick=safe(async()=>{
   const btn=$('reviewJoin'),panel=$('joinEvidence')
   const request=()=>JSON.stringify({source:P.source,inputs:i.deps.map(id=>P.items[id].name),values:i.values})
   const snapshot=request()
   btn.disabled=true
   panel.textContent='正在读取源表字典…'
   try{
    const r=await api('review_joins',JSON.parse(snapshot))
    if(!panel.isConnected)return
    if(snapshot!==request()){panel.textContent='内容已变更，请重新核对。';return}
    const keys=Object.entries(r.source_keys).map(([name,cols])=>name+' 主键 · '+(cols.join(' + ')||'待明确'))
    panel.innerHTML='<div class="box"><b>源端字典依据</b><pre>'+esc([...keys,'建议关联 · '+r.joins,...r.notes].join('\n'))+'</pre><small>仅核对字段和主键覆盖。采用后仍需逐项核对粒度与业务口径。</small><p><button id="useJoin">填入建议，重新核对</button></p></div>'
    $('useJoin').onclick=()=>{
     if(snapshot!==request()){panel.textContent='内容已变更，请重新核对。';return}
     i.values.joins=r.joins
     if(r.keys)i.values.keys=r.keys
     i.checks=[]
     draw()
    }
   }catch(e){panel.textContent=e.message}
   finally{btn.disabled=false}
  })
  if($('dictionary'))$('dictionary').onclick=safe(async()=>{
   const name=i.name.trim().toUpperCase(),src=source()
   if(!name||src?.kind!=='SAP'||!P.domain)throw Error('请选择 SAP 来源和业务域，并填写技术表名。')
   i.name=name;$('itemName').value=name
   $('dict').textContent='正在读取源表字段…'
   const r=await api('metadata',{source:P.source,domain:P.domain,name}).catch(e=>{if($('dict'))$('dict').textContent=e.message;throw e})
   if(name!==i.name.trim()||!$('dict'))return
   const previous=src.domains[P.domain]??null
   if(!previous?.includes(name)){
    if(!await BrainDialog.ask('将 '+name+' 追加登记到 '+src.name+' / '+P.domain+'，保留已有表。源字典已核验，确认后保存登记，不写入源系统。','登记候选源表','确认登记'))return
    const tables=[...(previous||[]),name]
    await api('assign',{source_id:P.source,domain:P.domain,previous,tables},'/api/v1/source-domains')
    src.domains[P.domain]=tables
   }
   const selected=i.values.fields.split(/[,，、\n]/).map(x=>x.trim().toUpperCase()).filter(Boolean)
   const missing=selected.filter(x=>!Object.hasOwn(r.fields,x))
   i.ddic=r
   const input=document.querySelector('[data-value=fields]')
   input.value=selected.filter(x=>Object.hasOwn(r.fields,x)).join(',');input.oninput()
   if(missing.length)await notice('源表未找到以下建议字段，已移出待确认值。'+missing.join('、'))
   $('dict').innerHTML='主键　'+esc(r.keys.join(' + '))+Object.entries(r.fields).map(([k,s])=>'<label><input name="field" type="checkbox" value="'+esc(k)+'" '+check(i.values.fields.split(',').includes(k))+'> '+esc(k+' · '+s)+'</label>').join('')
   $('dict').onchange=()=>{
    let el=document.querySelector('[data-value=fields]')
    el.value=Array.from(document.querySelectorAll('[name=field]:checked'),x=>x.value).join(',');el.oninput()
   }
  })
 }
 function save(confirm){
  i.name=i.name.trim()
  if(i.pin&&!asset(i))throw Error('请重新选择当前有效版本。')
  if(confirm){
   if(!i.name)throw Error('请指定名称。')
   if(i.kind==='table'&&!i.pin&&!reverse()&&source()?.kind==='SAP'){
    if(!source().domains[P.domain]?.includes(i.name))throw Error('请先点“读取字段目录”，确认登记到当前业务域。')
    if(!i.ddic||i.ddic.name!==i.name||i.ddic.source!==P.source)throw Error('请先读取当前来源的源表字典。')
    if(i.values.fields.split(',').some(x=>!Object.hasOwn(i.ddic.fields,x.trim())))throw Error('请从实际字段目录选择有效字段。')
   }
   if(i.bind&&i.deps.length!==2)throw Error('请选择一个基础模型和一个指标。')
   if(!i.pin){
    if(Object.keys(i.values).some(k=>!i.values[k]||!i.checks.includes(k)))throw Error('请逐项核对高亮口径，未知时可先保存调整。')
    if(!reverse()&&((i.bind?['model','metric']:C.parents[i.kind]).some(k=>!i.deps.some(x=>P.items[x].kind===k))||i.deps.some(x=>!P.items[x].confirmed)))throw Error('请先确认所需上游，或改用已启用版本。')
   }
  }
  if(i.pin)i.reference=asset(i)
  if(!confirm||JSON.stringify(original)!==JSON.stringify(i))invalidate(uid)
  Object.assign(original,i,{manual:true,selected:true,confirmed:confirm,stale:false})
  P.skips[i.kind]=false;P.question='';close();render()
 }
 draw()
}

function lockView(r){
 baseline=null;remarks=r.remarks||[];P=r.plan;out=r.results;fixed=true;older=r.latest>P.rev;log=r.events||[];samples=r.samples||[]
 open=new Set(rows().filter(x=>x.selected).map(x=>x.kind))
 context();render()
}
$('freeze').onclick=safe(async()=>{
 if(!P.goal.trim())throw Error('请补充建设目标。')
 const scope=rows().filter(i=>i.selected&&i.confirmed)
 const groupText=scope.map(i=>C.stages[i.kind]+' · '+i.name+' · '+(i.pin?'复用':reverse()?'建议补建':i.bind?'发布新版本并替代原版':i.kind==='graph'?'核验图谱':'创建并启用')).join('\n')
 const msg=reverse()?'仅确认临时清单，不执行。':'只锁定以下范围。稍后执行时允许只读限量取样，每版最多 '+C.budget+' 次。全范围试算另行确认。'
 if(!await BrainDialog.ask(msg+'\n'+groupText+(delta().length?'\n变更 · '+delta().join('\n'):'')+'\n其余 '+(rows().length-scope.length)+' 项不执行。','确认建设范围','确认清单'))return
 if(reverse()){P.rev++;lockView({plan:P,results:{}});return}
 lockView(await api('freeze',{plan:{...P,authorize:true}}))
})
const request=(action,extra={})=>api(action,{task:P.task,rev:P.rev,...extra})
async function execute(only){
 if(busy||older||reverse()||!fixed)return
 let list=ids().filter(x=>(!only||only.includes(x))&&out[x]?.state!=='done')
 if(!list.length)return
 if(!await BrainDialog.ask('按 v'+P.rev+' 逐项执行，成功项立即生效。只读取样不写源系统。涉及全范围试算时将另行确认。\n'+list.map(x=>P.items[x].name).join('、'),'执行确认','开始执行'))return
 busy=true;stop=false
 try{
  for(let uid of list){
   if(stop)break
   let i=P.items[uid],trace=null,trial=false
   if(!['ready','failed'].includes(out[uid]?.state))continue
   out[uid].state='busy';render()
   try{
    if(!i.pin&&(i.kind==='metric'||i.bind)){
     trial=true
     let data=await request('trial',{uid})
     let r=await fetch('/api/coordination',{cache:'no-store'})
     if(!r.ok)throw Error('无法读取试算路径。')
     let coord=await r.json()
     let m=coord.models.find(x=>x.model_id===data.model.id&&x.version===data.model.v)
     if(!m)throw Error('试算路径已变更。')
     if(!coord.full_sap&&m.bindings.some(x=>x.method_code==='D04.RFC'))throw Error('SAP 全范围查询 v1.2 未启用，不能用样本替代。')
     let {model_id,version,path_id,catalog_revision,bindings}=m
     let verified=await ModelSamples.view('verify',{pin:{model_id,version,path_id,catalog_revision,bindings},cfg:data.cfg,unit:data.unit,graph:data.graph,operation_id:crypto.randomUUID(),trace_id:crypto.randomUUID()})
     if(!verified||!await BrainDialog.ask('试算结果　'+verified.value+' '+verified.unit+' · 输入 '+verified.count+' 行\n追踪号 '+verified.trace,'核对并发布','确认发布'))throw Error('试算未完成或待人工确认。')
     trace=verified.trace;trial=false
    }
    const result=await request('execute',{uid,trace,confirmed:true})
    out=result.results
   }catch(e){
    let r=await request('open')
    out=r.results
    if(trial&&['ready','failed'].includes(out[uid]?.state))out=(await request('trial_failed',{uid})).results
    if(!['done','running','stale'].includes(out[uid]?.state))out[uid]={state:'failed',note:e.message}
   }
   render()
  }
 }finally{busy=false;render()}
}
$('run').onclick=safe(()=>execute())
$('retry').onclick=safe(()=>execute(ids().filter(x=>out[x]?.state==='failed')))
$('evidence').onclick=()=>showEvidence()
async function revise(){
 C=await api('inventory')
 baseline=structuredClone(P);remarks=[];fixed=false
 for(let i of rows()){
  if(['stale','failed','running'].includes(out[i.id]?.state))invalidate(i.id)
 }
 render()
}
$('revise').onclick=safe(revise)
$('audit').onclick=safe(async()=>{
 let r=await request('open')
 lockView(r)
 modal('执行依据 · '+P.task+' v'+P.rev,'<p>'+esc(P.actor+' · '+P.stamp)+'</p><pre>'+esc(log.map(x=>[x.stamp,P.items[x.uid]?.name,x.state,x.note,x.op].join(' · ')).join('\n')||'暂无执行记录')+'</pre><h3>只读取样</h3><pre>'+esc(samples.map(x=>[x.stamp,P.items[x.uid]?.name,x.kind,x.result,x.rows==null?'行数未知':x.rows+' 行',x.ms+' ms',x.definition].join(' · ')).join('\n')||'未取样')+'</pre>')
 if(r.latest<2)return
 const panel=$('content')
 panel.insertAdjacentHTML('afterbegin','<label>与 v'+P.rev+' 比较 <select id="compareRev"></select></label><pre id="versionDiff"></pre>'+
  (older?'<button id="restoreDraft">将当前查看的 v'+P.rev+' 恢复为待确认清单</button><small> 不改写已发布资产，需重新确认口径。</small>':''))
 const select=$('compareRev')
 for(let v=r.latest;v>0;v--)if(v!==P.rev)select.add(new Option('v'+v,v))
 const base=P
 select.onchange=safe(async()=>{
  const rev=Number(select.value)
  const other=await api('open',{task:base.task,rev})
  if(P!==base||!select.isConnected||Number(select.value)!==rev)return
  const changes=differences(base,other.plan)
  $('versionDiff').textContent='v'+base.rev+' → v'+rev+'\n'+(changes.join('\n')||'建设内容一致')
 })
 if(older)$('restoreDraft').onclick=safe(async()=>{
  const latest=await api('open',{task:base.task,rev:r.latest})
  if(latest.latest!==r.latest)throw Error('确认版已更新，请重新打开历史清单。')
  if(P!==base||!select.isConnected)return
  baseline=latest.plan
  P=structuredClone(base)
  P.rev=r.latest
  P.method='恢复自 v'+base.rev+' · 待重新核对'
  for(const k of ['signatures','ready','actor','stamp','authorize','connectionPin'])delete P[k]
  for(const item of rows()){
   item.confirmed=false;item.checks=[];item.stale=true
   delete item.ddic
   delete item.reference
  }
  out={};samples=[];remarks=[];log=[];fixed=older=false
  close();context();render()
 })
 await select.onchange()
})
$('history').onclick=safe(async()=>{
 let {versions}=await api('history')
 modal('历史清单',versions.map((v,n)=>'<button class="history" data-n="'+n+'"><b>'+esc(v.goal)+'</b><br>'+esc(v.stamp+' · v'+v.rev+' · '+v.task)+'</button>').join('')||'暂无已确认的正向任务。')
 for(let b of $('content').querySelectorAll('[data-n]'))b.onclick=safe(async()=>{
  if((!fixed||reverse())&&rows().length&&!await BrainDialog.ask('离开将放弃未确认的清单，仍要打开历史清单吗？'))return
  let v=versions[b.dataset.n]
  C=await api('inventory')
  lockView(await api('open',{task:v.task,rev:v.rev}));close()
 })
})
$('pdf').onclick=()=>{
 $('paper').innerHTML='<h1>'+esc($('heading').textContent)+'</h1>'+esc([P.goal,$('version').textContent,P.task,P.actor,P.stamp,P.sourceName||source()?.name,P.domain].filter(Boolean).join('\n'))+
 Object.entries(C.stages).map(([k,s])=>'<h2>'+s+'</h2>'+ (group(k).map(i=>'<section>'+esc(detail(i))+'</section>').join('')||'待明确需求')).join('')
 window.print()
}
function select(i,on){invalidate(i.id);i.selected=on}
$('list').onchange=e=>{
 let x=e.target,k=x.dataset.stage
 if(fixed)return
 if(k){
  P.skips[k]=!x.checked
  if(x.checked&&!group(k).length)newItem(k)
  group(k).forEach(i=>{if(i.selected!==x.checked)select(i,x.checked)});open.add(k)
 }else if(x.dataset.item)select(P.items[x.dataset.item],x.checked)
 render()
}
$('work').addEventListener('click',safe(async e=>{
 const b=e.target.closest('[data-cmd]')
 if(!b)return
 const {cmd,id}=b.dataset
 if(cmd==='stop'){stop=true;return}
 if(busy)return
 if(cmd==='expand'){if(open.has(id))open.delete(id);else open.add(id)}
 if(cmd==='edit')return edit(id)
 if(cmd==='execute')return execute([id])
 if(cmd==='recover'){out=(await request('recover',{uid:id})).results;render();return}
 if(cmd==='repair'){await revise();return edit(id)}
 if(cmd==='fixai'){
  const issue=P.items[id].name+' · '+out[id].note
  await revise()
  P.goal+='\n请针对以下问题调整建议，保留其他事项。'+issue
  $('goal').value=P.goal;return analyze()
 }
 if(fixed){render();return}
 if(cmd==='skip')select(P.items[id],false)
 if(cmd==='remove'){
  invalidate(id);delete P.items[id]
  rows().forEach(i=>i.deps=i.deps.filter(x=>x!==id))
 }
 if(cmd==='add'||cmd==='bind'){
  let k=id||'model',i=newItem(k)
  P.skips[k]=false;i.selected=true
  if(cmd==='bind'){i.bind=true;i.values={}}
  else suggest(i)
  open.add(k);render();return edit(i.id)
 }
 render()
}))
async function reset(direction){
 if((!fixed||reverse())&&(rows().length||P.goal)&&!await BrainDialog.ask('清单尚未持久保存。确定放弃并新建清单吗？'))return
 $('work').inert=true
 try{C=await api('inventory')}finally{$('work').inert=false}
 baseline=null;remarks=[];P=empty();P.direction=direction;out={};fixed=older=false;open.clear();$('more').value=''
 if(C.sources.length===1)P.source=C.sources[0].id
 if(C.domains.length===1)P.domain=C.domains[0]
 context();render()
 try{
  let r=await fetch('/api/brain/assist',{cache:'no-store'})
  if(!r.ok)throw Error()
  let cfg=await r.json();model=cfg.enabled&&cfg.has_key
  $('connection').textContent=model?'已启用 · '+cfg.model:'模型未连接 · 可手工添加清单项'
 }catch{model=false;$('connection').textContent='无法读取模型配置'}
}
$('reset').onclick=safe(()=>reset('forward'))
for(let d of ['reverse','forward'])$(d).onclick=safe(()=>P.direction!==d&&reset(d))
async function init(){
 await reset('forward')
 const query=new URLSearchParams(location.search)
 if(query.get('task') && query.get('rev')){
  lockView(await api('open',{task:query.get('task'),rev:Number(query.get('rev'))}))
  return
 }
 let k=location.hash.slice(1)
 if(!Object.hasOwn(C.stages,k))return
 let {records}=await api('origins',{kind:k})
 modal(C.stages[k]+' · AI 创建依据',records.map((x,n)=>'<button class="history" data-n="'+n+'">'+esc(x.name+' · v'+x.v+' · '+x.id+' · '+x.stamp)+'</button>').join('')||'本工作台暂无相关创建记录。')
 for(let el of $('content').querySelectorAll('[data-n]'))el.onclick=safe(async()=>{
  let x=records[el.dataset.n]
  lockView(await api('open',{task:x.task,rev:x.rev}));edit(x.uid)
 })
}

init().catch(e=>{
 $('guide').textContent=/版本不匹配/.test(e.message)?'开发服务仍在运行旧接口，请先关闭原开发窗口，再运行「启动开发.cmd」并刷新页面。':'无法读取目录 · '+e.message
 if(!C)for(let id of ['intro','dock','pdf','audit','history','reset'])$(id).inert=true
})
})()
