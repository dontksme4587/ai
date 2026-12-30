"""Versioned profile references and activity contracts. No source rows in the ledger."""
from datetime import date
from decimal import Decimal
from engine import ApiError
from formal import check,number
import brain_config

APPROVAL_STATES=tuple(brain_config.value("activity","approval_states"))
FIELDS={'event':'活动编号','start':'开始日期','end':'结束日期','subject':'适用对象','approval':'审批状态','evidence':'依据','delta':'明确增量','unit':'单位'}

def day(value):
    raw=str(value).strip()
    if len(raw)==8 and raw.isdigit():raw=raw[:4]+'-'+raw[4:6]+'-'+raw[6:]
    try:return date.fromisoformat(raw).isoformat()
    except ValueError:raise ApiError(422,'ACTIVITY_DATE','活动日期须为完整年月日。') from None

def text(v):
    check(isinstance(v,(str,int,float)) and 0<len(str(v).strip())<=brain_config.number("activity","max_text_length"),'字段为空或超过配置的长度上限。')
    return str(v).strip()

def record(raw):
    r={k:text(raw.get(k)) for k in ('event','subject','evidence','approval','source')}
    r.update(start=day(raw.get('start')),end=day(raw.get('end')))
    check(r['start']<=r['end'],'开始日期晚于结束日期。')
    check(r['approval'] in APPROVAL_STATES,'审批状态未识别，请核对状态映射。')
    if raw.get('delta') not in (None,''):
        r.update(delta=str(number(raw['delta']).normalize()),unit=text(raw.get('unit')))
    return r

def configure(db,ctx,b):
    from coordination import save,resources,selected,title,resolve,lock,metric_ids
    kind=b['action']
    if kind=='manual':
        r=record(b['record'])
        check(any(z['source_id']==r['source'] for m in ctx['models'] for z in m['bindings']),'归属来源不存在。')
        check(not any(all(old.get(k)==v for k,v in r.items()) and ('delta' in old)==('delta' in r)
                      for old in resources(db,'manual')),'该活动已经登记。')
        return save(db,'manual',r,'registered')
    check(kind in ('profile','activity','term'),'配置类别无效。')
    model=resolve(ctx,b['pin'])
    check(not model['inactive'],'存在非当前引用，请先核对业务模型。')
    node=b['node']
    bind=next((r for r in model['bindings'] if r['node']==node),None)
    check(bind,'请选择适用对象。')
    cfg=dict(pin=lock(model),node=node,name=title(b),object=bind['object'])
    if kind=='term':
        target=b.get('target')
        check(target in bind['attributes'] or target=='','术语目标不在该对象。')
        ref=next((a for a in ctx['term_entries'] if a['id']==b.get('entry_id') and a['version_no']==b.get('entry_version')),None)
        check(ref and ref['preferred_name']==cfg['name'],'请先在知识模型中发布术语归属，再选择有效版本。')
        check(not ref['system_name'] or ref['system_name']==ctx['source_names'].get(bind['source_id']),'术语不适用于当前来源。')
        cfg.update(target=target,entry_id=ref['id'],entry_version=ref['version_no'],authority=ref['authority'],enabled=b.get('enabled') is True)
    elif kind=='profile':
        ids=metric_ids(model,b,'metric')
        check(ids,'请至少选一个已通过绑定的指标。')
        check(b['domain'] in ctx['domains'],'业务域不存在。')
        identity=bind['identity']
        check(identity,'画像要求明确身份。')
        cfg.update(domain=b['domain'],dimension=identity[0] if len(identity)==1 else '按业务身份',metric_ids=ids)
    else:
        fields={k:v for k,v in b['fields'].items() if k in FIELDS and v}
        check(set(FIELDS)-set(fields)<={'delta','unit'} and bool(fields.get('delta'))==bool(fields.get('unit'))
              and len(set(fields.values()))==len(fields) and all(v in bind['attributes'] for v in fields.values()),
              '请完整映射活动字段，增量与单位须同时选择，字段不得重复。')
        codes=[text(x) for x in b['codes']]
        check(len(codes)==len(set(codes))==len(APPROVAL_STATES),'审批状态对应的源值应互不相同。')
        cfg.update(fields=fields,codes=dict(zip(codes,APPROVAL_STATES)),source=bind['source_id'])
    versions=[r for r in resources(db,kind) if r['name']==cfg['name'] and r['pin']['model_id']==model['model_id']]
    if versions:
        current=versions[0]
        check(b.get('prior')==current['version'],'同名配置已有版本，请选择该版本后修订。')
        return save(db,kind,cfg,'registered',key=current['id'],version=current['version']+1)
    return save(db,kind,cfg,'registered')

def prepare(db,ctx,b):
    from coordination import selected,resources,resolve
    from formal import gate
    rule=selected(resources(db,'activity'),b['id'],b['version'])
    gate(resolve(ctx,rule['pin']),{'preset':'metric'})
    window=[day(b['start']),day(b['end'])]
    check(window[0]<=window[1],'查询时间范围无效。')
    return rule,window,text(b['subject']),resources(db,'manual')

def identify(bundle,rows):
    rule,(start,end),subject,manual=bundle
    groups={}
    issues=[]
    def accept(r,origin):
        if r['subject']!=subject or r['start']>end or r['end']<start:return
        key=tuple(r[k] for k in ('source','event','subject','start','end'))
        groups.setdefault(key,[]).append(dict(r,origin=origin))
    for index,row in enumerate(rows,1):
        raw={k:row[v] for k,v in rule['fields'].items()}
        raw.update(source=rule['source'],approval=rule['codes'].get(str(raw['approval']).strip(),'未知'))
        try:accept(record(raw),'模型第 '+str(index)+' 行')
        except ApiError as e:issues.append({'行号':index,'原因':e.message})
    for r in manual:accept(r,'手工 '+r['id'])
    output=[]
    for entries in groups.values():
        r=entries[0]
        conflict=len({(x['approval'],x.get('delta'),x.get('unit')) for x in entries})>1
        verdict='冲突，不计入' if conflict else brain_config.value('activity','verdicts')[r['approval']]
        proof='；'.join(x['origin']+' · '+x['approval']+' · '+str(x.get('delta','无增量'))+x.get('unit','')+' · '+x['evidence'] for x in entries)
        output.append({'活动':r['event'],'对象':subject,'来源':r['source'],'有效期':r['start']+' 至 '+r['end'],
                       '交集':max(start,r['start'])+' 至 '+min(end,r['end']),'判定':verdict,'依据':proof})
    return output,issues
