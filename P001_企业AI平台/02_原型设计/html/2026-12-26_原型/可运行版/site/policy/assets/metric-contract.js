/* 任务 21 共同边界。只有一份模型。无写库、无业务样例、无假试算。 */
(function(g){
  'use strict';
  function copy(x){return JSON.parse(JSON.stringify(x))}
  function blank(){
    return {schema:1,id:'',name:'',request:'',description:'',formulaText:'',pendingRule:false,output:'',nodes:[]};
  }
  function links(model){
    return model.nodes.flatMap(n=>(n.inputs||[]).map((i,pos)=>({from:i.node,to:n.id,role:i.role,index:pos})));
  }
  function inspect(model){
    const seen=new Set(), visiting=new Set(), order=[], errors=[], needs=[];
    const byId=new Map();
    for(const n of model.nodes){
      if(!n.id||byId.has(n.id))errors.push({code:'NODE_ID',node:n.id});
      else byId.set(n.id,n);
    }
    function visit(id){
      if(visiting.has(id)){errors.push({code:'CYCLE',node:id});return}
      if(seen.has(id))return;
      const n=byId.get(id);
      if(!n){errors.push({code:'MISSING_NODE',node:id});return}
      visiting.add(id);
      for(const i of n.inputs||[])visit(i.node);
      visiting.delete(id);seen.add(id);order.push(id);
      if(n.kind==='field' && (!n.objectId||!n.attrId))needs.push({code:'FIELD',node:id,name:n.name});
      if(n.kind==='metric' && (!n.metricId||!n.version))needs.push({code:'REFERENCE',node:id,name:n.name});
    }
    if(model.output)visit(model.output);else errors.push({code:'OUTPUT',node:''});
    if(model.pendingRule)errors.push({code:'PENDING_RULE',node:model.output});
    return {order,needs,errors};
  }
  // 只读的视图投影。结构检查通过不代表可计算。
  const api=Object.freeze({schema:1,blank,copy,links,inspect});
  if(typeof module==='object' && module.exports)module.exports=api;
  else g.MetricContract=api;
})(typeof window==='object'?window:globalThis);
