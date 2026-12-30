"""Two controlled requests for SAP technical names. No business rows, asset creation or approval."""
from live_workspace import isolated, require
from pathlib import Path
from knowledge_parser import parse
import base64,sys,json

def run(h,api,path):
    src=dict(name=path.name,file=base64.b64encode(path.read_bytes()).decode())
    preview=api('knowledge/documents/preview',src)
    options=api('knowledge/library/systems',{})['items']
    owner=next((s for s in options if s['name']=='S4H'),None) or api('knowledge/library/system',dict(name='S4H'))
    archive=api('knowledge/documents/archive',dict(src,systemIds=[owner['id']],entryLines=[],confirmed=True,reparseVersion=preview.get('reparseVersion'),digest=preview['digest'],parser=preview['parser']))
    if not archive['reused']:
        api('knowledge/documents/publish',dict(id=archive['id'],version=archive['version'],before='待审核'))
    rows=parse(path.name,path.read_bytes())[0][:2]
    expected={p['cells']['技术名称'] for p in rows}
    require(expected=={'VBAK','VBAP'},'清单前两项不符')
    require(api('brain/assist')['provider']=='siliconflow','非联调模型')
    system=next(s for s in api('brain/guided',dict(action='inventory'))['sources'] if s['kind']=='SAP' and s['name']=='S4H')
    for p in rows:
        name=p['cells']['标准名称']
        code=p['cells']['技术名称']
        evidence=dict(text=name,source=dict(id=archive['id'],version=archive['version'],n=p['n'],value=code))
        entry=api('knowledge/entries',dict(preferred_name=name,technical_name=code,kind='sap_table',
                  definition=name,system_name=system['name'],aliases=['销售订单'],evidence=[evidence]))
        api('knowledge/entries/'+entry['id']+'/publish',dict(revision=entry['updated_at']))
    goal='请列出销售订单抬头、销售订单行项目的 SAP 源表，只规划这两张表。'
    accumulated=set()
    for round_no in (1,2):
        if round_no==2:goal+='在上面两张源表基础上，增加按行项目粒度的数据对象，订单号关联，其他环节先不做。'
        req=dict(goal=goal,purpose='guided',source=system['id'],pins=[],reverse=False)
        preview=api('brain/assist',dict(req,action='preview'))
        sent=json.loads(json.loads(preview['payload'])['messages'][-1]['content'])
        require(not sent['metadata'] and len(sent['knowledge'])==2 and
                {e['technical_name'] for e in sent['knowledge']}==expected,'未限定为两项目录知识')
        result=api('brain/assist',dict(req,action='send',confirmed=True,digest=preview['digest']))
        items=json.loads(result['text'].strip().removeprefix('```json').removesuffix('```'))['items']
        names={x['name'] for x in items if x['kind']=='table'}
        print('round',round_no,'trace',result['trace'],'names',sorted(names),'stages',[x['kind'] for x in items])
        # Like the checklist UI, retain the first turn when the follow-up only adds a data object.
        accumulated.update(names)
        require(accumulated==expected,'建议表与技术目录不一致')
        if round_no==2:
            data,=[x for x in items if x['kind']=='data']
            require(len(data['inputs'])==2 and set(data['inputs'])==accumulated,'关联来源不符')
            print('source order',data['inputs'])
            print('join candidate',data['values'].get('joins'),'keys',data['values'].get('keys'))
            require(result.get('validation',{}).get('grounded_tables')==sorted(expected),'缺少服务端逐表校验依据')
    meta={name:api('brain/guided',dict(action='metadata',source=system['id'],name=name)) for name in sorted(expected)}
    print('verified SAP dictionary',[(name,len(row['fields'])) for name,row in meta.items()])
    from guided_assets import parse_joins
    review=api('brain/guided',dict(action='review_joins',source=system['id'],inputs=data['inputs'],values=data['values']))
    print('reviewed', review)
    require(review['requires_confirmation'],'缺少人工确认机制')
    expected_card={'VBAP':'N:1','VBAK':'1:N'}[data['inputs'][0]]
    relations=parse_joins(review,data['inputs'],[])
    require(len(relations)==1 and relations[0][1]==expected_card and ['VBELN','VBELN'] in relations[0][2],'订单关联基数错误')
    require(set(review['keys'].split(','))=={'VBAP.VBELN','VBAP.POSNR'},'唯一键与行项目粒度不符')
    for right,(_,_,pairs) in zip(data['inputs'][1:],relations):
        for a,b in pairs:
            require(a in meta[data['inputs'][0]]['fields'] and b in meta[right]['fields'],'关联字段未通过源端核对')
    print('PASS two-turn planning and read-only DDIC check, no business rows or signoff.')

if __name__=='__main__':
    with isolated() as pair:run(*pair,Path(sys.argv[1]))
