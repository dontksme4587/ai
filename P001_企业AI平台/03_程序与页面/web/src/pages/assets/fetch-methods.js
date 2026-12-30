// Configuration only. Execution is restricted to registered adapters.
window.FetchMethods = (() => {
  const node=(parent,tag,text)=>{
    const el=document.createElement(tag);
    if(text!=null)el.textContent=text;
    parent.append(el);
    return el;
  };
  async function api(body){
    const r=await fetch('/api/fetch-methods',body?{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
    const data=await r.json();
    if(!r.ok)throw Error(data.error?.message||'取数方式读取失败');
    return data;
  }
  async function mount(root){
    root.textContent='正在读取取数方式…';
    let data;
    try{data=await api()}catch(e){root.textContent=e.message;return}
    root.replaceChildren();
    const bar=node(root,'div');bar.className='row';
    const group=node(bar,'select');group.setAttribute('aria-label','取数分类');
    group.add(new Option('全部分类',''));
    for(const g of data.groups)group.add(new Option(g.code+' · '+g.name,g.code));
    const query=node(bar,'input');query.placeholder='搜索编码、方式或场景';query.type='search';
    const add=node(bar,'button','＋ 新增方式');add.className='primary push';
    const status=node(root,'p');status.setAttribute('role','status');
    const editor=node(root,'div');
    const list=node(root,'div');
    let busy=false;
    async function save(action,record){
      if(busy)return;
      const {builtin,adapter,...item}=record;
      busy=true;root.inert=true;
      try{
        data=await api({action,item,revision:data.revision});
        editor.replaceChildren();add.disabled=false;list.inert=false;
        group.value='';query.value='';
        draw();
        status.textContent='已保存 · '+item.name+' · 目录 v'+data.revision;
      }catch(e){status.textContent=e.message;status.scrollIntoView({block:'nearest'})}
      finally{busy=false;root.inert=false}
    }
    function edit(row){
      editor.replaceChildren();
      add.disabled=true;list.inert=true;
      const form=node(editor,'form');
      const input=(label,value,max)=>{
        const el=node(node(form,'label',label),'input');
        el.value=value||'';el.maxLength=max;el.required=true;
        return el;
      };
      const cat=node(node(form,'label','分类'),'select');
      for(const g of data.groups)cat.add(new Option(g.code+' · '+g.name,g.code));
      cat.value=row?.group||group.value||data.groups[0].code;cat.disabled=!!row;
      const code=input('编码后缀',row?.code.split('.')[1],36);code.disabled=!!row;
      code.placeholder='英文开头，可含数字和下划线';code.pattern='[A-Za-z][A-Za-z0-9_]*';
      const name=input('方式名称',row?.name,48);name.disabled=!!row?.builtin;
      const timing=input('时效',row?.timing,32);
      const usage=input('适用场景',row?.usage,160);
      const buttons=node(form,'div');
      const cancel=node(buttons,'button','取消');cancel.type='button';cancel.onclick=()=>{editor.replaceChildren();add.disabled=false;list.inert=false;status.textContent='目录 v'+data.revision};
      node(buttons,'button','保存').className='primary';
      status.textContent=row?'编码与分类固定，修改说明不改变执行能力。':'新增方式默认停用，登记后还需接入执行能力。';
      form.onsubmit=e=>{
        e.preventDefault();
        save(row?'edit':'add',{code:cat.value+'.'+code.value.toUpperCase(),group:cat.value,
          name:name.value,timing:timing.value,usage:usage.value,enabled:row?.enabled??false});
      };
      form.scrollIntoView({block:'nearest'});
    }
    function draw(){
      list.replaceChildren();
      const q=query.value.trim().toLowerCase();
      for(const g of data.groups){
        if(group.value&&group.value!==g.code)continue;
        const rows=data.items.filter(x=>x.group===g.code&&[g.name,x.code,x.name,x.usage,x.adapter].join(' ').toLowerCase().includes(q));
        if(!rows.length)continue;
        node(list,'h3',g.code+'　'+g.name);
        for(const item of rows){
          const line=node(list,'div');line.className='method-entry';
          const title=node(line,'div');node(title,'b',item.name);node(title,'small',item.code);
          const info=node(line,'div');node(info,'span',item.usage);node(info,'small',item.timing);
          const state=node(line,'div');node(state,'span',item.enabled?'已启用':'已停用').className=item.enabled?'method-on':'muted';
          node(state,'small',item.adapter||'未接入执行能力');
          node(line,'button','编辑').onclick=()=>edit(item);
          node(line,'button',item.enabled?'停用':'启用').onclick=async()=>{
            if(item.enabled&&item.adapter&&!await BrainDialog.ask('停用后，'+item.adapter+'及相关保存校验将被阻止。确认停用？'))return;
            await save('edit',{...item,enabled:!item.enabled});
          };
        }
      }
      if(!list.children.length)node(list,'p','没有匹配的方式');
    }
    status.textContent='目录 v'+data.revision+' · 目录启用不代表已接入执行能力。';
    add.onclick=()=>edit(null);query.oninput=draw;group.onchange=draw;draw();
  }
  return {mount};
})();
