// Synthetic test cases only. No business data is read or persisted.
export const samples = {
  home: [{id:'ingest',title:'模拟入口',hint:'仅供测试'}],
  definitions: [{title:'模拟流程',description:'仅供测试',steps:['提交','复核']}],
  sources: {sources:[{id:'test-source',name:'模拟来源',kind:'本机文件'}]},
  strategies: {items:[{strategy_id:'test-strategy',revision_no:1,status:'draft'}]},
  flows: {items:[{flow_id:'test-flow',version:1,status:'draft'}]},
  tasks: {items:[{task_id:'test-task',status:'unknown'}]},
  capabilities: {items:[{capability_id:'test-capability',version:1,status:'unavailable'}]}
}
