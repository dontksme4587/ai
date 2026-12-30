async function brainAssets(kind){
 const profile=kind==='profile',term=kind==='term',model=current
 modal(term?'业务术语':profile?'业务画像':'活动感知','<div id="assetBody"></div>')
 const root=$('assetBody')
 const node=(p,t,s)=>{const n=document.createElement(t);p.append(n);if(s!=null)n.textContent=s;return n}
 const note=node(root,'p','读取配置…')
 const request=async body=>{
  const resp=await fetch('/api/brain/assets',body?{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({...body,trace_id:crypto.randomUUID(),operation_id:crypto.randomUUID()})}:{cache:'no-store'})
  const data=await resp.json()
  if(!resp.ok)throw Error(data.error?.message||'服务请求失败')
  return data
 }
 function button(p,label,fn){
  const el=node(p,'button',label)
  el.onclick=async()=>{el.disabled=true;try{await fn()}catch(e){note.textContent=e.message;note.scrollIntoView()}finally{el.disabled=false}}
 }
 function select(p,label,options,initial){
  const s=node(node(p,'label',label),'select')
  s.add(new Option('请选择',''))
  for(const [v,t] of options)s.add(new Option(t,v))
  s.value=initial??''
  return s
 }
 function input(p,label,type='text',value=''){
  const el=node(node(p,'label',label),'input');el.type=type;el.value=value;return el
 }
 const panel=(p,label)=>{const d=node(p,'details');node(d,'summary',label);return d}
 try{
  const data=await request()
  const m=data.models.find(x=>x.model_id===model.id&&x.version===model.r[8])
  note.textContent=model.name
  const records=(term?data.terms:profile?data.profiles:data.activities).filter(x=>x.pin.model_id===model.id)
  const latest=r=>records.find(x=>x.id===r.id)===r
  const save=async body=>{
   await request(body)
   await brainAssets(kind)
   toast('已保存，历史版本保留')
  }
  function editor(prior){
   const box=panel(root,prior?'修订 '+prior.name:'新建'+(term?'业务术语':profile?'画像定义':'活动字段映射'))
   box.open=true
   const name=term?select(box,'知识模型已发布术语',data.term_entries.map(t=>[t.id,[t.preferred_name,t.system_name,t.domain,'v'+t.version_no].filter(Boolean).join(' · ')]),prior?.entry_id):input(box,'名称','text',prior?.name)
   if(term){const a=node(box,'a','去知识库审核术语并在知识模型中发布 ↗');a.href='/#knowledge';a.target='_blank';a.rel='noopener'}
   const binding=select(box,'适用对象',m.bindings.map(b=>[b.node,b.object]),prior?.node)
   const detail=node(box,'section')
   binding.onchange=()=>{
    detail.replaceChildren()
    const b=m.bindings.find(z=>String(z.node)===binding.value)
    if(!b)return
    const {model_id,version,path_id,catalog_revision,bindings}=m
    const body=()=>({action:kind,pin:{model_id,version,path_id,catalog_revision,bindings},node:b.node,name:name.value,prior:prior?.version})
    if(term){
     const attr=select(detail,'属性（留空表示对象）',b.attributes.map(v=>[v,v]),prior?.target)
     const meaning=node(detail,'p')
     name.onchange=()=>{meaning.textContent=data.term_entries.find(t=>t.id===name.value)?.definition||'请先选择术语。'}
     name.onchange()
     const enabled=input(detail,'用于问题识别','checkbox');enabled.checked=prior?.enabled??true
     button(detail,'确认术语引用',async()=>{
      const t=data.term_entries.find(t=>t.id===name.value)
      if(!t)throw Error('请选择已发布术语。')
      await save({...body(),name:t.preferred_name,entry_id:t.id,entry_version:t.version_no,target:attr.value,enabled:enabled.checked})
      const {terms}=await request()
      catalog.aliases=terms.filter((x,i)=>x.enabled&&terms.findIndex(z=>z.id===x.id)===i)
      if($('assetList'))filterAssets()
     })
    }else if(profile){
     const domain=select(detail,'业务域',data.domains.map(x=>[x,x]),prior?.domain)
     node(detail,'p','按身份分组的正式指标结果可进入画像。当前身份 '+b.identity.join(' + '))
     const checks=m.metrics.filter(x=>x.state==='通过').map(x=>{
      const cb=input(detail,x.name+' v'+x.v,'checkbox')
      cb.checked=!!prior?.metric_ids.includes(x.id);return [x.id,cb]
     })
     if(!checks.length)node(detail,'p','尚无通过绑定的正式指标。')
     else button(detail,'保存画像定义',()=>save({...body(),domain:domain.value,metric_ids:checks.filter(x=>x[1].checked).map(x=>x[0])}))
    }else{
     node(detail,'p','来源 '+b.source+' · 增量与单位可同时留空。识别时才访问来源。')
     const fields=Object.entries(data.fields).map(([k,t])=>[k,select(detail,t,b.attributes.map(n=>[n,n]),prior?.fields[k])])
     const codes=['已审批','待审批','已撤销'].map(s=>input(detail,s+'对应源值','text',Object.keys(prior?.codes||{}).find(k=>prior.codes[k]===s)||s))
     button(detail,'保存映射',()=>save({...body(),fields:Object.fromEntries(fields.map(([k,v])=>[k,v.value])),codes:codes.map(n=>n.value)}))
    }
   }
   binding.onchange()
  }
  if(m){
   button(root,'新建'+(term?'业务术语':profile?'画像定义':'活动映射'),()=>editor())
   if(m.inactive.length||m.errors.length)node(root,'p','存在历史引用或绑定问题，请先在业务模型中处理。')
  }
  for(const r of records){
   const box=panel(root,[r.domain,r.name,'v'+r.version,r.object].filter(Boolean).join(' · '))
   box.open=latest(r)
   if(m&&latest(r))button(box,'修订',()=>editor(r))
   node(box,'p',r.pin.path_id+' · 模型 v'+r.pin.version)
   if(term){
    node(box,'p',[r.stale?'版本变化，需复核':r.enabled?'启用':'停用',r.legacy?'历史定义':'资料 v'+r.entry_version+(r.authority?' · 知识模型 v'+r.authority.version:' · 待核对归属'),r.target||'对象',r.meaning].join(' · '))
   }else if(profile){
    const matches=data.metrics.filter(x=>r.metric_ids.includes(x.metric_id)&&x.group_node===r.node&&(x.dimension===r.dimension||x.dimension==='按业务身份')&&x.pin.path_id===r.pin.path_id&&x.pin.model_id===r.pin.model_id&&x.pin.version===r.pin.version)
    const groups=[...new Set(matches.map(x=>x.group))]
    if(!groups.length){node(box,'p','还没有按 '+r.dimension+' 分组的正式结果。');continue}
    const group=select(box,r.dimension,groups.map(v=>[v,v]))
    const target=node(box,'div')
    group.onchange=()=>{
     target.replaceChildren()
     const scoped=matches.filter(x=>String(x.group)===group.value)
     const batch=select(target,'指标批次',[...new Map(scoped.map(x=>[x.trace_id,x.checked_at+' · '+x.trace_id]))])
     const out=node(target,'div')
     batch.onchange=()=>{
      out.replaceChildren()
      for(const id of r.metric_ids){
       const x=scoped.find(z=>z.metric_id===id&&z.trace_id===batch.value)
       if(!x){node(out,'p',id+' 本批无结果');continue}
       const details=panel(out,x.name+' v'+x.version+' · '+x.value+' '+x.unit)
       node(details,'p','结果号 '+x.id+' · '+x.scope+' · 追踪号 '+x.trace_id)
      }
     }
    }
   }else{
    node(box,'p',Object.entries(r.fields).map(([k,v])=>data.fields[k]+' → '+v).join('，'))
    const subject=input(box,'适用对象值'),start=input(box,'窗口开始','date'),end=input(box,'窗口结束','date')
    button(box,'手动识别活动',async()=>{
     if(!subject.value||!start.value||!end.value||start.value>end.value)throw Error('请填写对象和有效日期范围。')
     await ModelSamples.view('identify',{id:r.id,version:r.version,subject:subject.value,start:start.value,end:end.value,trace_id:crypto.randomUUID(),operation_id:crypto.randomUUID()})
    })
   }
  }
  if(kind==='activity'&&m){
   const box=panel(root,'手工登记活动')
   const sources=[...new Map(m.bindings.map(x=>[x.source_id,x.source]))]
   const source=select(box,'归属来源',sources)
   const inputs=Object.entries(data.fields).map(([k,t])=>[k,k==='approval'?select(box,t,['已审批','待审批','已撤销'].map(s=>[s,s])):input(box,t,['start','end'].includes(k)?'date':'text')])
   node(box,'p','增量与单位可留空。手工记录独立保留，不覆盖源系统。')
   button(box,'登记活动',()=>save({action:'manual',record:{source:source.value,...Object.fromEntries(inputs.map(([k,v])=>[k,v.value]))}}))
   const list=panel(root,'手工记录')
   for(const x of data.manual.filter(x=>sources.some(([id])=>x.source===id)))node(list,'p',[x.event,x.subject,x.start,x.end,x.approval,x.evidence].join(' · '))
  }
 }catch(e){note.textContent=e.message}
}