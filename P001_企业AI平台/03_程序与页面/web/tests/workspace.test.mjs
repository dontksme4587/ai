import assert from 'node:assert/strict'
import {createWorkspace, workspace, operations} from '../src/services/workspace.js'
import {scenario} from '../src/mocks/handlers/workspace.js'
import {readFileSync} from 'node:fs'
import {routeFor} from '../src/router/brain.js'
let calls = 0
globalThis.fetch = async () => { calls++; throw Error('offline') }
assert.equal(workspace.mock,false)
assert.throws(()=>createWorkspace({mock:true}),{code:'MOCK_HANDLER_REQUIRED'})
const test = mode => createWorkspace({mock:true,handler:scenario(mode)})
for (const name of Object.keys(operations)) {
  assert.equal((await test('ready')[name]())[0].simulation,true)
  assert.deepEqual(await test('empty')[name](),[])
  for (const [mode,status] of [['error',503],['invalid',502],['forbidden',403]])
    await assert.rejects(test(mode)[name](),{status})
  if (!operations[name][3]) await assert.rejects(workspace[name](),{code:'NOT_CONNECTED'})
}
assert.equal(calls,0)
await assert.rejects(workspace.home(),{code:'UNAVAILABLE'})
assert.equal(calls,1)
const cases=JSON.parse(readFileSync(new URL('../../fixtures/edge-cases/workspace.json',import.meta.url)))
for(const data of cases.home.slice(1)) {
  const service=createWorkspace({mock:true,handler:async()=>Response.json(data)})
  await assert.rejects(async()=>{for(const r of await service.home()) routeFor(r.id)})
}
const common={operation_id:'test-op',trace_id:'test-trace'}
const requests={
  infer:{strategy_id:'test',revision_no:1,metric_results:[{request_id:'m1',caliber_version:1},{request_id:'m2',caliber_version:2}]},
  trial:{flow_id:'test',version:1},trigger:{task_id:'test',version:1},
  invoke:{capability_id:'test',version:1,step_id:'step',flow_run_id:'run'}
}
for (const [name,body] of Object.entries(requests)) {
  const input={...common,...body}
  await assert.rejects(workspace[name](input),/服务连接中断/)
  await assert.rejects(test('ready')[name]({}),{code:'INVALID_FIELD'})
  await assert.rejects(test('invalid')[name](input),{code:'INVALID_RECEIPT'})
  assert.deepEqual(await test('ready')[name](input),{...common,executed:false,simulation:true,status:'simulated'})
}
await assert.rejects(test('ready').infer({...common,...requests.infer,metric_results:[]}),{code:'INVALID_METRICS'})
assert.equal(calls,1+Object.keys(requests).length)
console.log('PASS service contracts, no network fallback, invalid routes')
