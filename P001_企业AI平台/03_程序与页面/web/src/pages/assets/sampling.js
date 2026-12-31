const ModelSamples = (() => {
  async function request(kind, definition, check_only=false, signal) {
    const url=({identify:'/api/brain/identify',verify:'/api/flows/verify',metric:'/api/strategy/metrics',trial:'/api/flows/trials',task:'/api/automation/runs',graph:'/api/graph/instances'})[kind]
    const r=await fetch(url||'/api/sampling',{signal,method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(url?definition:{kind,definition,check_only}),cache:'no-store'});
    const data=await r.json();
    if(!r.ok){
      const error=Error(data.error?.message || '取样失败，请检查来源配置。');
      error.details=data.error?.details;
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
    element(head,'th',v.formal?'行号':problem && v.name.endsWith('属性冲突')?'序号':'样本行号');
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
      element(panel,'p','本次未收到执行依据，请核对查询状态和源端函数版本。');
      return;
    }
    for(const [i,item] of items.entries()){
      const entry=element(panel,'article');
      const title=element(entry,'h3',(i+1)+' · '+item.name);
      const count=Number.isInteger(item.returned)?' · 返回 '+item.returned+' 行':'';
      if(item.kind==='file'){
        element(entry,'p',['文件快照',item.file,item.sheet,item.version].filter(Boolean).join(' · ')+count);
        element(entry,'p',item.lookup.length?'按关联字段回查 · '+item.lookup.join(' + '):
          '按 '+item.keys.join(' + ')+(item.formal?' 降序读取完整版本':' 降序取前 100 行'));
        element(entry,'p','来源为锁定文件，未发送源系统 SQL。');
        continue;
      }
      element(entry,'p','SAP '+item.sid+' / '+item.client+' · Z_AI_DYNAMIC_QUERY'+count);
      element(entry,'p',item.source_time?'源端时间 '+item.source_time:'源端未回传时间，页面时间为本机校验时间');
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
  function showTrace(panel,data){
    if(!data)return
    const head=element(panel,'article')
    if(data.trace_id)element(head,'p','追踪号 '+data.trace_id+' · 操作号 '+data.operation_id)
    if(data.model_name)element(head,'h3',data.model_name+' v'+data.version+' · '+data.model_id)
    if(data.path_id)element(head,'p','语义路径 '+data.path_id)
    for(const t of data.tasks||[]){
      const keys=t.edge?.keys.map(x=>x.join(' = ')).join('、')
      element(head,'p','子计划 '+(t.node+1)+' · '+t.name+' · '+t.merge+
        (t.edge?' · 依赖 '+(t.parent+1)+' · '+t.edge.label+' '+t.edge.card+' · '+keys:''))
    }
    for(const x of data.lineage||[])element(head,'p',x.kind+' · '+x.name+(x.version==null?'':' v'+x.version+' · '+x.id)+' · '+x.mapping)
    for(const x of data.plans||[]){
      element(head,'h3',(x.name||'查询')+' · '+x.plan_id+' v'+x.plan_version)
      if(x.reference)element(head,'p',x.reference.method+' · '+x.reference.id+' v'+x.reference.version)
      element(head,'p',x.strategy+' · '+(x.strategy_status==='enabled'?'编译通过':'执行条件未满足')+' · 路由 '+(x.route||'未标注')+' · '+(x.route_reason||'暂无路由说明')+' · '+x.stages.join(' → '))
      element(head,'p',x.table_count+' 个表引用 · '+x.join_count+' 次连接 · '+x.link_count+' 对关联字段 · '+x.field_count+' 个投影字段')
      element(head,'p','粒度 '+(x.grain.join(' + ')||'未声明')+' · '+(x.estimated_rows==null?'估算行数未知':'估算 '+x.estimated_rows+' 行')+' · 成本分 '+(x.cost_score??'未知')+' · '+x.estimate_basis)
    }
    if(data.reports?.length){
      const section=element(head,'details')
      section.open=data.reports.some(r=>r.severity==='阻断')
      element(section,'summary','规则校验 · '+data.reports.length+' 项')
      for(const r of data.reports){
        element(section,'p',[r.severity,r.node,r.rule+' v'+r.version,r.source,r.fields.join(' + '),r.actual,'预期 '+r.expected,r.advice].filter(Boolean).join(' · '))
      }
    }
    panel.prepend(head)
  }
  function showRelations(parent,reports) {
    for(const r of reports || []) {
      if(r.rule!=='relation')continue;
      if(r.missing?.length){
        const detail=element(parent,'details');
        element(detail,'summary',r.node+' · '+r.missing.length+' 组无匹配记录');
        element(detail,'p',r.missing.map(key=>key.join(' + ')).join('、'));
      }
      element(parent,'p',[r.node,r.actual,(r.fields||[]).join('、'),r.advice].filter(Boolean).join(' · '));
    }
  }

  function guidance(message) {
    if(/未映射|映射缺失|未完成映射|属性缺失/.test(message))return '请在业务对象中核对属性与已发布来源版本。';
    if(/未命中|未完全命中|找不到匹配|无匹配|未找到贯通|没有匹配|零匹配/.test(message))return '请核对两端关联键和筛选范围。无匹配记录不能按零值计算。';
    if(/多路汇入|循环或不可达|唯一的起点|未连通/.test(message))return '请保留一个起点，按方向逐段连接，每个对象只接收一条入边。';
    if(/缺失值|无数据|没有数据|无可用数据/.test(message))return '请核对来源版本和缺失字段，空值不等于零。';
    if(/尚未接入|不支持.*运算/.test(message))return '当前计算能力不支持该公式，不能确认试算。';
    return '';
  }

  async function view(kind,definition) {
    if(['task','trial','verify','metric'].includes(kind)){
      const ok=await new Promise(resolve=>{
        const dialog=element(document.body,'dialog');dialog.className='sample-view';
        element(dialog,'strong','确认读取真实来源');
        element(dialog,'p',definition.confirmLabel||'按已锁定的业务模型与来源执行。关闭窗口仅清除页面明细，不撤销已提交的查询。');
        element(dialog,'button','取消').onclick=()=>dialog.close();
        element(dialog,'button','确认执行').onclick=()=>dialog.close('yes');
        dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==='yes')};
        dialog.showModal();
      });
      if(!ok)return false;
      definition={...definition,confirmed:true};
      delete definition.confirmLabel;
    }
    const modal=element(document.body,'dialog');
    modal.className='sample-view';
    modal.setAttribute('aria-label','查看实例');
    const header=element(modal,'div');
    const heading=element(header,'strong',['identify','metric','verify','trial','task'].includes(kind)?'执行与依据':'查看实例');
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
    const status=element(modal,'p',kind==='business'?'正在按关联关系取样并校验业务对象整体身份…':'正在按配置读取并校验…');
    status.setAttribute('role','status');
    const controller=new AbortController();
    modal.onclose=()=>{
      controller.abort();modal.replaceChildren();modal.remove();
      if(kind==='graph'&&typeof toast==='function')toast('已关闭并清除本次页面样本')
    };
    modal.showModal();
    try {
      const data=await request(kind,definition,false,controller.signal);
      if(!modal.open)return;
      showEvidence(panel,data.evidence);
      showTrace(panel,data);
      const quality=Object.entries(data.quality||{}).map(([k,q])=>k+' '+(q.percent==null?'未测':q.percent+'%')+' ('+q.n+'/'+q.d+')')
      if(quality.length)element(modal,'p',quality.join(' · '));
      toggle.disabled=false;
      const issues=data.problems || [];
      const failed=data.passed===false||data.run_status==='failed'||data.notes.some(msg=>msg.startsWith('未通过'))||
        data.reports?.some(r=>r.severity==='阻断');
      showRelations(modal,data.reports);
      const sources=(data.evidence||[]).filter(x=>x.kind==='file').map(x=>x.name+' '+(x.version||'版本未返回'));
      if(sources.length)element(modal,'p','来源版本 · '+[...new Set(sources)].join('、'));
      status.textContent=(failed?'校验未通过 · ':'')+data.checked_at+(data.mode==='formal'?' · 正式查询，关闭后清除明细':' · 临时取样，关闭后清除');
      const trialOK=kind==='verify' && data.mode==='verification' && data.passed===true &&
        !failed && !data.warning && data.run_status==='completed' && data.trace_id &&
        data.verification?.value!=null && data.verification.count!=null && Boolean(data.verification.unit);
      if(kind==='verify')heading.textContent='全范围试算 · 不生成正式结果';
      if(kind==='verify' && !trialOK && !failed && !data.warning){
        status.textContent='缺少完整试算回执，暂不能确认。请查看依据后重新试算。';
        status.className='sample-failed';
      }
      if(trialOK){
        if(data.verification.groups?.length)renderRows(modal,{name:'分组试算',formal:true,total:data.verification.groups.length,rows:data.verification.groups.map(x=>({'分组':x.label,'结果':x.value}))});
        status.textContent=data.checked_at+' · 输入 '+data.verification.count+' 行 · '+(definition.cfg?.dim||'整体')+' · '+data.verification.value+' '+data.verification.unit+' · 关闭后清除明细';
        for(const v of data.views)v.formal=true;
      }
      if(data.mode==='formal' && kind!=='verify'){
        heading.textContent='正式查询结果';
        for(const v of data.views)v.formal=true;
        for(const m of data.metric_summary||[])element(modal,'p',m.name+(m.dimension?' · '+m.dimension+'='+m.group:'')+' · '+m.value+' '+m.unit);
      }
      if(data.warning){
        status.textContent='⚠ 未取得实例，暂未验证 · '+data.checked_at+' · '+data.warning;
        status.style.color='#97520a';
      }else if(failed)status.className='sample-failed';
      if(failed && kind==='verify' && !data.warning)status.textContent='试算未通过，请核对下方原因与来源依据。';
      const methods=Object.values(data.methods||{});
      if(methods.length)element(modal,'p','本次取数 · '+methods.join('、'));
      for(const message of new Set(data.notes.filter(m=>m.startsWith('未通过'))))
        element(modal,'p',[message.replace(/^未通过[：: ]*/,''),guidance(message)].filter(Boolean).join(' ')).className='sample-failed';
      for(const v of issues)renderRows(modal,v,true);
      for(const message of new Set(data.notes.filter(m=>!m.startsWith('未通过'))))
        element(modal,'p',message);
      for(const v of data.views)renderRows(modal,v);
      if(trialOK)return {...data.verification,trace:data.trace_id,sources:sources.join('、')};
    } catch(e){
      if(!modal.open)return;
      status.textContent=[e.message,guidance(e.message)].filter(Boolean).join(' ');
      showRelations(modal,e.details?.reports);
      status.className='sample-failed';
      showEvidence(panel,e.evidence);showTrace(panel,e.details);
      if(e.evidence?.length)element(panel,'p','仅列出失败前已收到的取样依据。');
      toggle.disabled=false;
    }
  }
  return {view,request};
})();

