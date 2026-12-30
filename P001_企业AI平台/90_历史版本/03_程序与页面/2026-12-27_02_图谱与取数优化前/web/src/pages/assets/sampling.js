const ModelSamples = (() => {
  async function request(kind, definition, check_only=false) {
    const r=await fetch('/api/sampling',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({kind,definition,check_only}),cache:'no-store'});
    const data=await r.json();
    if(!r.ok){
      const error=Error(data.error?.message || '取样失败，请检查来源配置。');
      error.evidence=data.error?.details?.evidence;
      throw error;
    }
    return data;
  }
  function element(parent,tag,text) {
    const node=document.createElement(tag);
    if(text!=null) node.textContent=String(text);
    parent.append(node);
    return node;
  }
  function renderRows(parent,v,problem=false) {
    const wrap=element(parent,'article');
    const conflict=v.kind==='source_conflict';
    const marked=new Set(conflict?['冲突属性']:v.fields || []);
    const count=conflict?new Set(v.numbers).size+' 个样本行 · '+v.total+' 项冲突':v.total+' 行';
    const title=element(wrap,'h3',v.name+' · '+count);
    if(problem)wrap.className='sample-issue';
    const columns=conflict?v.fields:[...new Set([...marked,...v.rows.flatMap(row=>Object.keys(row))])];
    const scroll=element(wrap,'section');
    const table=element(scroll,'table');
    if(conflict)table.className='sample-conflict';
    const head=element(element(table,'thead'),'tr');
    element(head,'th',problem && v.name.endsWith('属性冲突')?'序号':'样本行号');
    for(const col of columns)element(head,'th',col);
    const body=element(table,'tbody');
    const draw=start=>{
      body.replaceChildren();
      for(let i=start;i<Math.min(start+100,v.rows.length);i++){
        const tr=element(body,'tr');
        element(tr,'td',v.numbers?.[i] ?? i+1);
        for(const col of columns){
          const value=v.rows[i][col];
          const cell=element(tr,'td',value==null||String(value).trim()===''?'（空）':value);
          if(marked.has(col))cell.className='issue-key';
        }
      }
      scroll.scrollTop=0;
    };
    draw(0);
    if(v.rows.length>100){
      const pages=element(title,'select');
      pages.setAttribute('aria-label','问题记录分页');
      for(let i=0;i<v.rows.length;i+=100)
        element(pages,'option',(i+1)+'–'+Math.min(i+100,v.rows.length)+' 行').value=i;
      pages.onchange=()=>draw(Number(pages.value));
    }else if(v.total>v.rows.length)element(title,'small',' · 显示前 '+v.rows.length+' 行');
  }
  function showEvidence(panel,items) {
    panel.replaceChildren();
    if(!items?.length){
      element(panel,'p','本次未收到取样依据，请核对查询状态和源端函数版本。');
      return;
    }
    for(const [i,item] of items.entries()){
      const entry=element(panel,'article');
      const title=element(entry,'h3',(i+1)+' · '+item.name);
      const count=Number.isInteger(item.returned)?' · 返回 '+item.returned+' 行':'';
      if(item.kind==='file'){
        element(entry,'p',['文件快照',item.file,item.sheet,item.version].filter(Boolean).join(' · ')+count);
        element(entry,'p',item.lookup.length?'按关联字段回查 · '+item.lookup.join(' + '):
          '按 '+item.keys.join(' + ')+' 降序取前 100 行');
        element(entry,'p','本次读取文件快照，未执行 SQL。');
        continue;
      }
      element(entry,'p','SAP '+item.sid+' / '+item.client+' · Z_AI_DYNAMIC_QUERY'+count);
      if(item.strategy){
        const risk=item.risk_flags?.length?' · 风险提示 '+item.risk_flags.join('、'):'';
        const plan=item.plan_id?' · 计划 '+item.plan_id+(item.plan_version?' v'+item.plan_version:''):'';
        const maps=item.mapping_versions?.length?' · 映射 '+item.mapping_versions.join('、'):'';
        element(entry,'p','执行策略 · '+item.strategy+plan+maps+(risk||' · 已通过计划编译'));
      }
      if(!item.sql){
        element(entry,'p','源端未返回本次 SQL，请核对 SAP 函数版本。').className='sample-failed';
        continue;
      }
      const copy=element(title,'button','复制 SQL');
      copy.type='button';
      copy.onclick=async()=>{
        try{await navigator.clipboard.writeText(item.sql);copy.textContent='已复制';}
        catch{copy.textContent='请手动复制';}
      };
      element(entry,'p','源端回传的 ABAP SQL（动态子句已展开） · 查询读取 '+item.selected+' 行');
      element(entry,'pre',item.sql).tabIndex=0;
      element(entry,'p',(item.lookup?'按模型路径的键值回查。':'关联后按主表主键倒序保留前 100 组。')+
        '最多返回 5000 行，第 5001 行用于检测超限。');
    }
  }
  async function view(kind,definition) {
    const modal=element(document.body,'dialog');
    modal.className='sample-view';
    modal.setAttribute('aria-label','查看实例');
    const header=element(modal,'div');
    element(header,'strong','查看实例');
    const toggle=element(header,'button','查看依据');
    toggle.type='button';
    toggle.disabled=true;
    toggle.setAttribute('aria-expanded','false');
    element(header,'button','关闭').onclick=()=>modal.close();
    const panel=element(modal,'aside');
    panel.className='sample-evidence';
    panel.hidden=true;
    toggle.onclick=()=>{
      panel.hidden=!panel.hidden;
      toggle.textContent=panel.hidden?'查看依据':'收起依据';
      toggle.setAttribute('aria-expanded',String(!panel.hidden));
      modal.scrollTop=0;
    };
    const status=element(modal,'p',kind==='business'?'正在按关联关系取样并校验业务对象整体身份…':'正在按配置读取样本并校验…');
    status.setAttribute('role','status');
    modal.onclose=()=>modal.remove();
    modal.showModal();
    try {
      const data=await request(kind,definition);
      if(!modal.open)return;
      showEvidence(panel,data.evidence);
      toggle.disabled=false;
      const issues=data.problems || [];
      const failed=data.notes.some(msg=>msg.startsWith('未通过'));
      status.textContent=(failed?'校验未通过 · ':'')+data.checked_at+' · 临时取样，关闭后清除';
      if(failed)status.className='sample-failed';
      const methods=Object.values(data.methods||{});
      if(methods.length)element(modal,'p','本次取数 · '+methods.join('、'));
      for(const message of new Set(data.notes.filter(m=>m.startsWith('未通过'))))
        element(modal,'p',message.slice(5)).className='sample-failed';
      for(const v of issues)renderRows(modal,v,true);
      for(const message of new Set(data.notes.filter(m=>!m.startsWith('未通过'))))
        element(modal,'p',message);
      for(const v of data.views)renderRows(modal,v);
    } catch(e){
      if(!modal.open)return;
      status.textContent=e.message;
      status.className='sample-failed';
      showEvidence(panel,e.evidence);
      if(e.evidence?.length)element(panel,'p','仅列出失败前已收到的取样依据。');
      toggle.disabled=false;
    }
  }
  return {view,request};
})();
