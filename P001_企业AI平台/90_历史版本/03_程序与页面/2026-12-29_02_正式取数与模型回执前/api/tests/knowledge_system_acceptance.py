"""由 knowledge_materials_acceptance 在相同的隔离目录继续验收。"""
def inspect_system(req,doc,other,m,page,el,src,url,entry,md):
    def library(action,p,status=200):
        return req('library/'+action,p,status)
    def group(kind,name,parent=''):
        return library('group',dict(kind=kind,name=name,parent=parent))['id']
    folder=group('folder',entry['system_name'])
    child=group('folder',entry['module'],folder)
    tag=group('tag',entry['module'])
    topic=group('topic',src.stem)
    library('group',dict(id=folder,kind='folder',name=src.stem,parent=child),422)
    for ids in ([],[tag],[child],[tag,child,topic]):
        library('organize',dict(doc,name=src.stem,groups=ids))
        results={x['id'] for x in library('list',dict(scope=folder))['items']}
        assert (doc['id'] in results)==(child in ids)
        assert (doc['id'] in {x['id'] for x in library('list',dict(scope='loose'))['items']})==(child not in ids)
    link=library('link',dict(src=doc['id'],dst=other['id'],kind='citation',note=src.name))
    model=dict(model=m['id'],rev=m['version_no'])
    targets=library('nodes',model)['items']
    first,second=targets[:2]
    assert first['id']!=second['id']
    args=dict(model,id=doc['id'],version=doc['version'],confirmed=True,kind='evidence',node=first['id'],n=1)
    library('bind',dict(args,confirmed=False),422)
    library('bind',dict(args,n=doc['count']+1),422)
    bind=library('bind',args)
    library('bind',args,422)
    library('bind',dict(args,node=second['id'],kind='mapping_note'))
    library('bind',dict(args,id=topic,version=0,n=-1,kind='definition'))
    assert len(library('attachments',model)['items'])==3
    library('organize',dict(doc,name=src.name,groups=[child,tag]))
    assert len(library('attachments',model)['items'])==3
    assert library('route',dict(q=first['label']))['total']
    passages=library('passages',dict(q=entry['technical_name']))
    assert any(p['id']==doc['id'] and p['chunk_id'] for p in passages['items'])
    print('folder, tags, topic, cycle, multiple bindings, reverse lookup and semantic lookup OK')
    page.wait_for_load_state('networkidle')
    page.reload()
    page.set_default_timeout(9000)
    dot=el('[data-point="'+doc['id']+'"]')
    dot.click()
    el('#contentBody').get_by_text('模型依据',exact=False).first.wait_for()
    el('#contentBody .km-parts .km-note').first.wait_for()
    el('#contentBody select[aria-label="选择知识模型"]').select_option(index=1)
    el('#contentBody select[aria-label="绑定节点"] option').nth(1).wait_for(state='attached')
    el('#contentBody select[aria-label="绑定节点"]').select_option(index=1)
    el('#contentBody select[aria-label="绑定类型"]').select_option('rule')
    el('#contentBody').get_by_text('确认挂载',exact=True).click()
    el('#contentBody').get_by_text('规则依据 · 人工挂载',exact=False).first.wait_for()
    added=next(x for x in library('attachments',dict(id=doc['id']))['items'] if x['kind']=='rule')
    library('unbind',dict(id=added['id'],confirmed=True))
    el('#closeContent').click()
    el('[data-mode="tag"]').click()
    el('.km-rail .km-item button').first.click()
    el('.km-file').first.wait_for()
    el('[data-mode="files"]').click()
    el('.km-file button').first.click()
    el('#closeContent').click()
    el('[data-tab="model"]').click()
    el('[data-model="'+m['id']+'"] h3').click()
    el('#meaningPanel summary').click()
    el('#meaningPanel .km-main').first.wait_for()
    el('#closeDialog').click()
    page.wait_for_load_state('networkidle')
    page.goto(url+'/知识库.html?model='+m['id']+'&rev=1&node='+first['id'])
    page.locator('.km-inline').get_by_text('查看依据',exact=True).click()
    page.locator('#contentBody').get_by_text('定位原文',exact=True).first.click()
    page.locator('#contentBody .km-quote').nth(1).wait_for()
    assert not page.locator('#dialog .km-canvas [data-point="'+doc['id']+'"]').count()
    page.locator('#closeContent').click()
    library('unbind',dict(id=bind['id'],confirmed=True))
    assert len(library('attachments',model)['items'])==2
    library('unlink',dict(id=link['id'],confirmed=True))
    assert req('documents/locate',dict(doc,n=1))['part']['text']
    page.wait_for_load_state('networkidle')
    page.goto(url+'/#knowledge')
    el('[data-tab="model"]').click()
    prior=library('bind',dict(args,model=md['id'],node=md['definition']['concepts'][0]['node_id'],kind='case'))
    el('[data-model="'+md['id']+'"] h3').click()
    old=md['definition']['concepts'][0]
    el('.cName').first.fill(old['name']+' · '+entry['module'])
    el('#change').fill(src.name)
    el('#save').click()
    el('#dialog').wait_for(state='hidden')
    edited=req('models/'+md['id'])
    assert edited['version_no']==2 and edited['definition']['concepts'][0]['node_id']==old['node_id']
    assert req('models/'+md['id']+'/versions/1')['definition']['concepts'][0]['name']==old['name']
    req('models/'+md['id']+'/publish',{})
    inherited=library('attachments',dict(model=md['id'],rev=2))['items']
    assert any(x['kind']=='case' and x['node']==old['node_id'] and x['id']!=prior['id'] for x in inherited)
    library('unbind',dict(id=prior['id'],confirmed=True),422)
    print('content views, canvas, exact quote, detach, rename, inheritance and frozen model history OK')
    term=req('entries',dict(kind='term',preferred_name=entry['preferred_name'],definition=entry['preferred_name'],
                 aliases=[entry['technical_name']],evidence=src.name))
    req('entries/'+term['id']+'/publish',{})
    assert req('search',dict(q=entry['technical_name'],kind='term'))['entries'][0]['pending']
    item=dict(name=entry['preferred_name'],term_id=term['id'],term_version=term['version_no'])
    definition=dict(name=entry['preferred_name'],definition=dict(concepts=[item],evidence=src.name))
    owner=req('models',definition)
    req('models/'+owner['id']+'/publish',{})
    duplicate=req('models',definition)
    req('models/'+duplicate['id']+'/publish',{},422)
    assert req('search',dict(q=entry['technical_name'],kind='term'))['entries'][0]['authority']['model']==owner['id']
    el('[data-tab=search]').click()
    el('#question').fill(entry['preferred_name'])
    el('#sourceLookup').click()
    el('#matches .km-quote').first.wait_for()
    el('#routeKnowledge').click()
    el('#matches').get_by_text('术语 · ',exact=False).first.wait_for()
    print('terms pending, unique ownership, five-category routing from unified entry OK')
    page.wait_for_load_state('networkidle')
