// Shared editor. Native objects, mappings and graph edges remain in their original editors.
class ModelSemantics extends HTMLElement {
  constructor(){
    super()
    this.attachShadow({mode:'open'})
  }
  setup(kind,id,read,spec,change){
    Object.assign(this,{kind,modelId:id,read,spec:structuredClone(spec||{}),change})
    this.shadowRoot.innerHTML=`<style>
      :host{display:block;margin:10px 0;font:14px/1.6 system-ui;color:#223957}
      details{border:1px solid #dbe4ef;border-radius:8px;background:white;padding:9px 14px}
      summary{color:#1759a4;cursor:pointer;font-weight:600}
      section{padding:10px 0;border-top:1px solid #e5ebf3}
      small{color:#59718b} p{margin:5px 0;overflow-wrap:anywhere}
      select,input,button{font:inherit;padding:5px 9px;border:1px solid #cddbea;border-radius:6px;background:white;color:inherit;max-width:100%;min-width:0}
      button,a{color:#155fae;cursor:pointer}button:hover{background:#eef6ff}
      .line{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:5px 0}
      .line input,.line select{flex:1 1 140px} .warn{color:#ad4700}
      .list{max-height:170px;overflow:auto} strong{margin-right:12px}
    </style><details><summary>模型语义 · 术语、概念、映射、关系、约束规则</summary>
      <p>画布和对象已有的定义自动列出。补充说明只用于解释，取数仍按业务配置执行。</p>
      <button type="button">刷新画布与引用</button><div aria-live="polite"></div></details>`
    this.box=this.shadowRoot.querySelector('div')
    this.shadowRoot.querySelector('details').ontoggle=e=>{if(e.target.open)this.refresh()}
    this.shadowRoot.querySelector('button').onclick=()=>this.refresh()
  }
  async refresh(){
    const seq=this.seq=(this.seq||0)+1
    this.box.textContent='正在读取定义…'
    try{
      const response=await fetch('/api/knowledge/semantic-sections',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:this.kind,id:this.modelId,data:this.read()})})
      const result=await response.json()
      if(seq!==this.seq)return
      if(!response.ok)throw Error(result.message||'请重启新版开发服务后重试')
      this.result=result
      this.render()
    }catch(e){if(seq===this.seq)this.box.textContent='读取失败 · '+e.message}
  }
  render(){
    const {groups,choices,users}=this.result
    const put=(parent,tag,text,cls)=>{
      const el=document.createElement(tag)
      el.textContent=text||''
      if(cls)el.className=cls
      parent.append(el)
      return el
    }
    const button=(row,label,fn)=>{const b=put(row,'button',label);b.type='button';b.onclick=fn}
    const opt=(s,v,t)=>s.add(new Option(t,v))
    const visit=(row,r,title)=>{
      const a=put(row,'a',title)
      a.target='_blank';a.rel='noopener'
      a.href=r.kind==='知识模型'?'/知识库.html?history='+encodeURIComponent('models/'+r.id+'/versions/'+r.version):
        '/模型目录.html?knowledgeRef='+encodeURIComponent(r.id)+'&v='+encodeURIComponent(r.version)+'#business'
    }
    this.box.replaceChildren()
    for(const [k,g] of Object.entries(groups)){
      const section=put(this.box,'section')
      const part=this.spec[k]||{}
      const local=[...(part.local||[])],links=[...(part.links||[])]
      const save=(empty='未定义')=>{
        this.spec[k]={empty,local,links}
        this.change(this.spec)
        this.render()
      }
      const count=g.items.length+local.length+links.filter(l=>!l.bind).length
      const heading=put(section,'div',null,'line')
      put(heading,'strong',k)
      if(count)put(heading,'small',count+' 项 · 引用 '+links.length+' 项')
      else if(this.change){
        const status=put(heading,'select')
        status.setAttribute('aria-label',k+'空白状态')
        for(const state of ['未定义','暂不适用'])opt(status,state,state)
        status.value=part.empty||'未定义'
        status.onchange=()=>save(status.value)
      }else put(heading,'small',part.empty||'未定义')
      const list=put(section,'div',null,'list')
      for(const item of g.items)put(list,'p',item.label+(item.unavailable?' · 来源待复核':'')+' · '+(links.some(l=>l.bind===item.key)?'已关联':'本模型定义'))
      local.forEach((t,i)=>{
        const row=put(list,'div',null,'line')
        put(row,'span',t+' · 本地说明')
        if(this.change)button(row,'移除',()=>{local.splice(i,1);save()})
      })
      links.forEach((l,i)=>{
        const r=l.ref
        const hit=choices.find(x=>x.group===k&&['kind','id','version','key'].every(p=>x.ref[p]===r[p]))
        const target=g.items.find(x=>x.key===l.bind)
        const row=put(section,'div',null,'line')
        put(row,'span',(target?target.label+' ← ':'')+(hit?.label||'定义不可用')+' · '+(l.note||l.bind?'引用并补充':'引用已有定义'))
        visit(row,r,(hit?.model||r.id)+' v'+r.version+' ↗')
        if(!hit?.active||l.bind&&!target)put(row,'span','需复核 · 不自动换版','warn')
        if(l.note)put(row,'span',l.note)
        if(this.change)button(row,'解除引用',()=>{links.splice(i,1);save()})
      })
      if(!this.change)continue
      const row=put(section,'div',null,'line')
      const mode=put(row,'select')
      mode.setAttribute('aria-label',k+'维护方式')
      opt(mode,'','添加…')
      opt(mode,'ref','引用已有定义')
      opt(mode,'plus','引用并补充')
      opt(mode,'local','本地语义说明')
      const fields=put(section,'div',null,'line')
      mode.onchange=()=>{
        fields.replaceChildren()
        if(!mode.value)return
        let pool,sel,bind,note
        if(mode.value!=='local'){
          pool=choices.filter(x=>x.active&&x.group===k)
          if(!pool.length){put(fields,'small','另一类模型暂无已发布的对应定义，可先在本模型维护。');return}
          const search=put(fields,'input');search.placeholder='搜索模型或条目'
          sel=put(fields,'select')
          search.oninput=()=>{
            sel.replaceChildren();opt(sel,'','选择已发布的'+k)
            pool.forEach((x,i)=>{
              const t=x.label+' · '+x.model+' v'+x.ref.version
              if(t.toLowerCase().includes(search.value.toLowerCase()))opt(sel,i,t)
            })
          }
          search.oninput()
          if(mode.value==='plus'){
            bind=put(fields,'select');opt(bind,'','对应本地项（可选）')
            for(const n of g.items)if(!links.some(l=>l.bind===n.key))opt(bind,n.key,n.label)
          }
        }
        if(mode.value!=='ref'){
          note=put(fields,'input');note.maxLength=500
          note.placeholder=bind?'补充说明或选择本地项':'仅记录语义，不替代执行配置'
        }
        const msg=put(fields,'small',null,'warn')
        button(fields,'加入',()=>{
          const text=note?.value.trim()||''
          if(note&&!text&&!bind?.value){msg.textContent='请补充内容或关联本地项';return}
          if(sel){
            if(!sel.value){msg.textContent='请选择引用';return}
            const ref=pool[sel.value].ref
            if(links.some(l=>l.ref.id===ref.id&&l.ref.key===ref.key&&l.ref.version===ref.version&&(l.bind||'')===(bind?.value||''))){
              msg.textContent='已引用该定义';return
            }
            links.push({ref,note:text,bind:bind?.value||''})
          }else{
            if(local.includes(text)||g.items.some(x=>x.label===text)){msg.textContent='定义已存在';return}
            local.push(text)
          }
          save()
        })
      }
    }
    if(users.length)put(this.box,'strong','被以下已发布模型引用')
    for(const u of users)visit(put(this.box,'p'),u,u.model+' v'+u.version+' · '+u.group+' · 引用本模型 v'+u.locked+' ↗')
  }
}
customElements.define('model-semantics',ModelSemantics)
