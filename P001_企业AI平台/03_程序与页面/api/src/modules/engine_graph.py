"""Graph-engine projection over the published semantic model."""
import capability_runtime as runtime
from engine import ApiError
import semantics

def require(ok,msg):
    if not ok: raise ApiError(422,'GRAPH_PATH_INVALID',msg)

@runtime.governed('GRAPH.QUERY')
def query(h,task):
    pin=(task.get('params') or {}).get('modelPin') or {}
    require(pin.get('model_id') and pin.get('version') and pin.get('path_id'),'图谱查询需要已发布模型路径。')
    # The orchestration context is the canonical published-model projection.
    # The semantic directory remains the source for terms and rule definitions.
    # Keeping both projections here avoids creating a second graph/model store.
    from coordination import context as orchestration_context
    semantic_ctx=semantics.directory(h)
    ctx=orchestration_context(h)
    model=next((x for x in ctx.get('models',[]) if x['model_id']==pin['model_id'] and x['version']==pin['version'] and x['path_id']==pin['path_id']),None)
    require(model,'模型路径或版本已变化，请重新核对。')
    nodes=[];edges=[]
    for i,b in enumerate(model['bindings']):
        nodes.append({'id':i,'name':b['object'],'source':b['source'],'attributes':b.get('attributes',[]),'version':b['tables'][0].get('current_version') if b.get('tables') else None})
        if b.get('parent') is not None:
            edge=b.get('edge') or {}
            edges.append({'from':b['parent'],'to':i,'cardinality':edge.get('card'),'keys':edge.get('keys',[]),'conditions':edge.get('conditions',[]),'version':model['version'],'source':b.get('source')})
    paths=[]
    args=task.get('params') or {}; start=args.get('fromNode'); target=args.get('toNode'); max_hops=int(args.get('maxHops',12))
    if start is not None or target is not None:
        require(isinstance(start,int) and isinstance(target,int) and 0<=start<len(nodes) and 0<=target<len(nodes),'多跳路径的起点和终点无效。')
        adjacency={i:[] for i in range(len(nodes))}
        for e in edges:
            adjacency[e['from']].append((e['to'],e)); adjacency[e['to']].append((e['from'],e))
        def walk(node,seen,chain):
            if len(chain)-1>max_hops:return
            if node==target:paths.append({'nodes':chain[:],'edges':[next(e for e in edges if {e['from'],e['to']}=={chain[i],chain[i+1]}) for i in range(len(chain)-1)]});return
            for nxt,_ in adjacency.get(node,[]):
                if nxt not in seen:walk(nxt,seen|{nxt},chain+[nxt])
        walk(start,{start},[start])
    for edge in edges:
        edge['domain']=nodes[edge['from']]['name'];edge['range']=nodes[edge['to']]['name']
        edge['sourceVersion']=nodes[edge['from']].get('version')
    semantic_links=[]
    for n in nodes:
        for attr in n['attributes']:
            semantic_links.append({'node':n['name'],'property':attr,'mapsTo':{'source':n['source'],'field':attr},'version':n['version']})
    return {'method':'SEMANTIC_PATH','pathId':pin['path_id'],'version':model['version'],'nodes':nodes,'edges':edges,'paths':paths,
            'terms':[dict(x,version=x.get('version',1)) if isinstance(x,dict) else x for x in semantic_ctx.get('terms',[])],
            'constraints':[dict(x,version=x.get('version',1)) if isinstance(x,dict) else x for x in semantic_ctx.get('rules',[])],
            'semanticLinks':semantic_links,'crossLayerRefs':[{'node':n['id'],'source':n['source'],'attributes':n['attributes'],'version':n['version']} for n in nodes],
            'evidenceRefs':task.get('evidenceRefs',[])}
