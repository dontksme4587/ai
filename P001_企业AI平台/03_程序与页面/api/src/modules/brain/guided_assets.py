"""Translate confirmed items to the existing brain services. No free-form SQL."""
import json
import uuid
from types import SimpleNamespace

import formal
from knowledge_support import JOIN_TYPES, CARDINALITIES
import models_engine
import sampling
import semantics
import sap_source
from engine import ApiError
from guided import demand, words, digest, state, inventory


def parse_joins(p,names,rules):
    from knowledge_support import confirm_join
    lines=[] if p['joins']=='无' else p['joins'].splitlines()
    demand(len(lines)==len(names)-1,'每个关联表都需指定一行关联规则。')
    result=[]
    for name,line in zip(names[1:],lines):
        parts=[s.strip() for s in line.split('|')]
        demand(len(parts)==4 and parts[0]==name and parts[1] in JOIN_TYPES
               and parts[2] in CARDINALITIES,'按组成顺序填写 关联表|INNER 或 LEFT|基数|主字段=关联字段。')
        pairs=[]
        for pair in parts[3].split('&'):
            keys=[field.strip() for field in pair.split('=')]
            demand(len(keys)==2 and all(keys) and keys not in pairs,'请检查关联字段对是否缺失或重复。')
            pairs.append(keys)
        confirm_join(rules,names[0],name,parts[1],parts[2],[[names[0]+'.'+a,name+'.'+b] for a,b in pairs])
        result.append((parts[1],parts[2],pairs))
    return result

def data_definition(h, i, parents):
    p=i['values']
    demand(p['filter']=='全部','当前自动创建仅支持全部记录，其他过滤请在数据对象页维护。')
    store=h.engine.store
    tables=[store.get_table(x['id']) for x in parents]
    main=tables[0]
    fields={t['table_name']:{m['raw']:m for m in t['mapping']} for t in tables}
    demand(len(fields)==len(tables) and len({t['source_id'] for t in tables})==1,'需要同一来源、不同的源表。')
    joins=[]
    for t,(how,card,keys) in zip(tables[1:],parse_joins(p,[t['table_name'] for t in tables],[])):
        pairs=[]
        for left,right in keys:
            l=fields[main['table_name']].get(left)
            r=fields[t['table_name']].get(right)
            demand(l and r,'关联字段不在已接入的源表中。')
            pairs.append(dict(left=l['pos'],right=r['pos']))
        joins.append(dict(table_id=t['id'],how=how,card=card,on=pairs,fixed=[]))
    keys=words(p['keys'])
    attrs=[]
    labels=set()
    codes=set()
    for t in tables:
        for f in t['mapping']:
            raw=f['raw']
            full=t['table_name']+'.'+raw
            name=f.get('label') or raw
            if name in labels:
                name+='（'+full+'）'
            labels.add(name)
            code=raw if raw not in codes else t['table_name']+'_'+raw
            codes.add(code)
            attrs.append(dict(name=name,code=code,unique_key=full in keys,
                mapping=dict(type='direct',table_id=t['id'],pos=f['pos'],field=raw)))
    demand(keys and sum(a['unique_key'] for a in attrs)==len(keys),'唯一键需逐个填写 表名.字段名，用逗号分隔。')
    return dict(created_via='ai',name=i['name'],source_id=main['source_id'],main_table_id=main['id'],
                grain=p['grain'],manual_key=True,joins=joins,attributes=attrs,rule_text='')


def business_definition(h,i,parents):
    p=i['values']
    demand(p['merge']=='按同名属性合并','多来源仅支持同名属性按业务身份合并，其他关系请人工维护。')
    keys=words(p['keys'])
    attrs={}
    for x in parents:
        o=h.engine.store.get_object(x['id'])
        v=h.engine.store.get_object_version(o['published_version_id'])
        names=[a['name'] for a in v['definition']['attributes']]
        demand(keys and set(keys)<=set(names),'所有来源均须包含完整的业务身份属性。')
        for name in names:
            attrs.setdefault(name,dict(name=name,key=name in keys,show=True,mappings=[]))['mappings'].append(
                dict(object_id=x['id'],object_version_no=x['v'],attr_name=name))
    return dict(origin='ai',name=i['name'],description=p['grain'],attrs=list(attrs.values()),
                objects=[dict(object_id=x['id'],version_no=x['v']) for x in parents])


def graph_for(i,parents):
    p=i['values']
    demand(p['filter']=='全部','仅支持全部范围，请勿忽略筛选条件。')
    nodes=[dict(name=f"{o['name']} · v{o['v']} · {o['id']}",type='业务对象',x=100+280*n,y=120)
           for n,o in enumerate(parents)]
    edges=[]
    lines=[] if p['relations']=='无' else p['relations'].splitlines()
    demand(len(lines)==len(nodes)-1,'请从主对象到每个关联对象分别填写关系。')
    for n,line in enumerate(lines,1):
        x=[s.strip() for s in line.split('|')]
        demand(len(x)==3 and x[1] in ('1:1','1:N','N:1','N:M'),'按组成顺序填写 关系名称|基数|起点属性=终点属性。')
        pairs=[[t.strip() for t in pair.split('=')] for pair in x[2].split('&')]
        demand(all(len(pair)==2 and pair[0] in parents[0]['fields'] and pair[1] in parents[n]['fields']
                   for pair in pairs),'关系匹配属性无效。')
        edges.append(dict(a=0,b=n,label=x[0],card=x[1],keys=pairs))
    return dict(nodes=nodes,edges=edges)


def trial_info(h,i,parents):
    if i['kind']=='model':
        m,metric=parents
        row=next(r for r in state(h)['state']['metrics'] if r[15]['id']==metric['id'])
        return dict(model=m,cfg=formal.verified(row),unit=row[11],graph=model_row(h,m)[9])
    p=i['values']
    demand(len(parents)==2,'请选择一个数据对象和一条已发布业务模型路径。')
    d=next(x for x in parents if x['kind']=='data')
    m=next(x for x in parents if x['kind']=='model')
    demand(p['filter']=='全部' and p['basis'] in ('全期间，非金额','全期间，按原字段值'),
           '只支持全期间、全部记录。含税转换及时间筛选请转指标编辑器。')
    op={'记录数':'count','去重数':'count','非空数':'count','平均':'avg','求和':'sum'}.get(p['formula'])
    demand(op and p['attribute'] in d['fields'],'请核对公式和输入属性。')
    demand(p['dim']=='无' or p['dim'] in d['fields'],'分组属性不存在。')
    uid='src_'+d['id'].replace('-','_')+'_v'+str(d['v'])
    agg=dict(k=op,args=[[0,p['attribute']]],x=420,y=100)
    if op=='count':
        agg['countMode']=p['formula']
    cfg=dict(nodes=[dict(k='obj',id=uid,args=[],x=100,y=100),agg],root=1,dim='' if p['dim']=='无' else p['dim'])
    return dict(model=m,cfg=cfg,unit=p['unit'],graph=None)


def model_row(h,m):
    return next(r for r in state(h)['state']['models'] if r[15]['id']==m['id'] and r[2]==1)


def save_model(h,body):
    def response(status,result):
        if status!=200:
            err=result['error']
            raise ApiError(status,err['code'],err['message'])
        return result
    proxy=SimpleNamespace(model_db=h.model_db,objengine=h.objengine,bizengine=h.bizengine,engine=h.engine,send_json=response)
    return models_engine.validate_and_save(proxy,body)


def create_model(h,plan,i,parents,key,trace,remember):
    metric=i['kind']=='metric'
    binding=i.get('bind',False)
    data=state(h)
    st=data['state']
    domain=plan['domain']
    demand(domain in st['groups'],'请选择有效的业务域。')
    mid=str(uuid.uuid5(uuid.NAMESPACE_URL,key))
    group='metrics' if metric else 'models'
    rows=st[group]
    p=i['values']
    meta=dict(id=mid,family=mid,variant=mid,source='AI 创建',logs=['AI 创建 · '+plan['task']],
              runs=[],dir='正向',checked=False,bindings=[],route=[],fixed='全部',branch='保留全部',
              loop='遇环阻断',scene='默认场景',guided=key)
    meta['def']='全部'
    r=[i['name'],st['groups'].index(domain),0,1,plan['goal'],'','','',1,dict(nodes=[],edges=[]),None,None,None,None,None,meta]
    if metric:
        info=trial_info(h,i,parents)
        cfg=info['cfg']
        proof=json.loads(json.dumps(cfg))
        for n in proof['nodes']:
            n.pop('x',None)
            n.pop('y',None)
        meta.pop('bindings')
        meta.update(cfg=cfg,title=p['formula'],rule=p['formula']+' · '+p['attribute'],checked=True,verifyTrace=trace,verifyModel=info['model']['id'],
                    proof=json.dumps([proof,None,'全部'],ensure_ascii=False,separators=(',',':')))
        r[11]=info['unit']
        r[5]=p['formula']+' · '+p['attribute']
        demand(formal.has_receipt(h,trace,r),'请先核对本项全范围试算结果。')
    elif binding:
        m,metric_asset=parents
        base=model_row(h,m)
        demand(base[0]==i['name'] and domain==st['groups'][base[1]],'绑定只能沿用已确认的基础模型名称和业务域。')
        demand(not base[15].get('bindings'),'已有绑定，请在模型页人工核对并升级。')
        metric_row=next(x for x in st['metrics'] if x[15]['id']==metric_asset['id'])
        demand(formal.has_receipt(h,trace,metric_row,base[9]),'需核对本次绑定试算。')
        r=json.loads(json.dumps(base))
        r[2]=0
        r[3]=1
        r[6]=metric_asset['name']
        r[8]+=1
        r[15].update(id=mid,variant=mid,guided=key,source='AI 创建',logs=meta['logs'],bindings=[
            dict(id=metric_asset['id'],name=metric_asset['name'],v=metric_asset['v'],title=metric_row[15].get('title') or metric_asset['name'],
                 field='自动匹配',rule=metric_row[15].get('rule',''),state='通过',verifyTrace=trace)])
    else:
        r[9]=graph_for(i,parents)
        r[5]=r[9]['nodes'][0]['name']
        meta.update(path=p['path'],route=list(range(len(r[9]['edges']))))
    warning=''
    if not metric:
        sample=sampling.advisory_check(h.objengine,'model',r[9])
        warning=sample.get('warning','')
        data['sample_proof']=sampling.issue(r[9])
    old=next((x for x in rows if x[15]['id']==mid),None)
    demand(not any(x[0]==i['name'] and x[15]['family']!=r[15]['family'] for x in rows),'同名模型已存在，请重新选择复用或更名。')
    if old is None:
        rows.append(r)
        data=save_model(h,data)
    else:
        demand(old==r,'模型草稿已更改，请人工核查。')
    remember(mid,digest(r))
    draft=next(x for x in data['state'][group] if x[15]['id']==mid)
    draft[2]=1
    draft[15]['logs'].append('AI 创建 · 确认发布')
    if not metric:
        data['sample_proof']=sampling.issue(draft[9])
    save_model(h,data)
    return mid,warning


def execute(h,plan,i,parents,key,trace,prior,remember):
    k=i['kind']
    name=i['name']
    warn=''
    store=h.engine.store
    if k=='graph':
        demand(len(parents)==1 and i['values']['scope']=='完整模型','请选择一个模型，范围为完整模型。')
        model=parents[0]
        g=next(x for x in semantics.directory(h)['models'] if x['row'][15]['id']==model['id'])
        demand(g['tasks'] and all(x['severity']=='通过' for x in g['checks']),'请先解决模型路径和映射校验问题。')
        demand(all(x.get('state')=='通过' for x in g['row'][15].get('bindings',[])),'指标绑定尚未通过。')
        sample=sampling.advisory_check(h.objengine,'model',g['row'][9])
        demand(sample.get('passed'),sample.get('warning') or '路径未取得有效样本，待核验。')
        return dict(kind=k,id=g['path_id'],v=model['v'],name=name,pin=digest(g['checks']),detail='已核验语义图及实例路径'),warn
    if k=='table':
        demand(not any(t['source_id']==plan['source'] and t['table_name']==name for t in store.list_tables()),
               '源表已存在，请确认后改为复用。')
        result=sap_source.handle(h.engine,'metadata',dict(source_id=plan['source'],domain=plan['domain'],
                                                         table=name,fields=words(i['values']['fields'])))
        uid=result['tables'][0]['id']
    elif k in ('data','business'):
        biz=k=='business'
        engine=h.bizengine if biz else h.objengine
        get=store.get_biz_object if biz else store.get_object
        version=store.get_biz_object_version if biz else store.get_object_version
        if prior:
            uid,signature=prior
            obj=get(uid)
            demand(obj and not obj['published_version_id'] and obj['draft_version_id'] and
                   digest(version(obj['draft_version_id'])['definition'])==signature,'草稿已变化，需人工核查。')
        else:
            demand(not any(o['name']==name for o in (store.list_biz_objects() if biz else store.list_objects())),
                   '同名对象已存在，请核对并复用或更名。')
            d=(business_definition if biz else data_definition)(h,i,parents)
            d['description']=(d.get('description','')+' · AI 创建 · '+plan['task']+' v'+str(plan['rev'])+' / '+i['id']).strip(' ·')
            created=(engine.create_object if biz else engine.create_root)(dict(definition=d))
            uid=created['object']['id']
            remember(uid,digest(version(get(uid)['draft_version_id'])['definition']))
        engine.publish_object(uid)
        warn=version(get(uid)['published_version_id'])['validation'].get('sample_check',{}).get('warning','')
    else:
        uid,warn=create_model(h,plan,i,parents,key,trace,remember)
    asset=next((x for x in inventory(h)['assets'] if x['id']==uid and x['kind']==k),None)
    demand(asset,'发布后未读到有效资产，请先核查原操作。')
    return asset,warn
