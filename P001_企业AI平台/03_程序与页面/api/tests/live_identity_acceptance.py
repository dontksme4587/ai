"""One manual live invocation with published PO metadata only. Never auto-approve."""
from live_workspace import isolated,require
import model_assist,brain_config

def run(h,api):
    endpoint='brain/assist'
    catalog=model_assist.assets(h)
    ref,=[key for key,x in catalog.items() if x['kind']=='data' and x['name']=='PO' and x['version']==1]
    config=api(endpoint)
    require(config['enabled'] and config['has_key'],'本机没有启用凭据')
    req=dict(purpose='identity',refs=[ref])
    p=api(endpoint,dict(req,action='preview'))
    require(config['provider']=='siliconflow','非联调服务商')
    require(set(catalog[ref])=={'kind','name','version','attributes','identity'},'外发字段不匹配')
    print('model',config['model'],'metadata',ref,'columns',len(catalog[ref]['attributes']),'digest',p['digest'])
    api(endpoint,dict(req,action='send',confirmed=False,digest=p['digest']),expect='MODEL_INPUT')
    # Limit the isolated process for one real network call, then restore it before explicit retry.
    timeout=brain_config.section('model_assist')['timeout_seconds']
    saved=timeout['value']
    try:
        timeout['value']=1
        failed=api(endpoint,dict(req,action='send',confirmed=True,digest=p['digest']),expect='MODEL_TIMEOUT')
    finally:
        timeout['value']=saved
    req['retry_of']=failed['details']['trace']
    original=api(endpoint,dict(action='receipt',trace=req['retry_of']))
    require(original['review']=='failed' and original['error']=='MODEL_TIMEOUT','缺少失败回执')
    print('timeout',req['retry_of'],'retry timeout',saved)
    p=api(endpoint,dict(req,action='preview'))
    result=api(endpoint,dict(req,action='send',confirmed=True,digest=p['digest']))
    detail=api(endpoint,dict(action='receipt',trace=result['trace']))
    require(detail['retry_of']==req['retry_of'] and detail['digest']==original['digest'],'重试链路断裂')
    print('trace',result['trace'],'review',detail['review'],'validation',detail['validation'])
    require(detail['response']==result['text'] and detail['payload']==p['payload'],'原文错误')
    if not detail['validation']['valid']:
        require(detail['review']=='invalid','无效候选未拦截')
        api(endpoint,dict(action='review',confirmed=True,trace=result['trace'],decision='accepted'),expect='MODEL_INPUT')
    else:
        require(detail['review']=='pending','错误的人工确认状态')
    require(detail['validation']['valid'],'候选校验未通过')
    require(set(detail['validation']['items'][0]['identity'])==set(catalog[ref]['identity']),'与实际唯一键有差异，须复核')
    require(api(endpoint)['history'][0][3]==result['trace'],'调用历史缺失')
    print('PASS: identity matches published keys. No human approval recorded.')

if __name__=='__main__':
    with isolated() as pair:
        run(*pair)
