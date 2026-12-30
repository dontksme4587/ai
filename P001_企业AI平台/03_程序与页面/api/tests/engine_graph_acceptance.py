"""Deterministic multi-hop graph-engine contract checks."""
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT/'api/src/modules/brain'),str(ROOT/'api/src/modules')]
import engine_graph
import coordination


def require(ok, message):
    if not ok:
        raise AssertionError(message)


def run():
    old_directory=engine_graph.semantics.directory
    old_context=coordination.context
    try:
        engine_graph.semantics.directory=lambda h: {
            'terms':[{'term':'订单','version':2}],
            'rules':[{'rule':'唯一键','version':3}],
        }
        coordination.context=lambda h: {'models':[{
            'model_id':'model-1','version':4,'path_id':'path-1',
            'bindings':[
                {'object':'订单','source':'SAP','attributes':['order_id'],
                 'tables':[{'current_version':7}]},
                {'object':'订单行','source':'SAP','attributes':['order_id','item_id'],
                 'parent':0,'edge':{'card':'1:N','keys':['order_id'],'conditions':[]},
                 'tables':[{'current_version':7}]},
                {'object':'交付','source':'SAP','attributes':['order_id','delivery_id'],
                 'parent':1,'edge':{'card':'1:N','keys':['order_id'],'conditions':[]},
                 'tables':[{'current_version':8}]},
            ]
        }]}
        result=engine_graph.query(None,{'evidenceRefs':['evidence-1'],'params':{
            'modelPin':{'model_id':'model-1','version':4,'path_id':'path-1'},
            'fromNode':0,'toNode':2,'maxHops':4
        }})
        require(len(result['nodes'])==3 and len(result['edges'])==2,'图谱节点或边缺失')
        require(result['paths'] and result['paths'][0]['nodes']==[0,1,2],'多跳路径未返回')
        require(result['edges'][0]['domain']=='订单' and result['edges'][0]['range']=='订单行','定义域/值域缺失')
        require(result['edges'][0]['cardinality']=='1:N' and result['edges'][0]['keys']==['order_id'],'基数或连接键缺失')
        require(result['edges'][1]['sourceVersion']==7,'来源版本缺失')
        require(result['terms'][0]['version']==2 and result['constraints'][0]['version']==3,'语义版本缺失')
        require(result['evidenceRefs']==['evidence-1'],'证据链丢失')
        print('PASS graph multi-hop, path constraints, domain/range/cardinality/key/version/source and evidence')
    finally:
        engine_graph.semantics.directory=old_directory
        coordination.context=old_context


if __name__=='__main__':
    run()
