// Workspace reads and versioned coordination requests.
// name: [method, path, response collection, live]
export const operations = {
  home: ['GET', '/_ui/services/home.json', null, true],
  definitions: ['GET', '/_ui/services/standard-flows.v1.json', null, true],
  sources: ['GET', '/api/v1/sources', 'sources', true],
  strategies: ['GET', '/api/strategy/versions', 'items', true],
  flows: ['GET', '/api/flows', 'items', true],
  tasks: ['GET', '/api/automation/tasks', 'items', true],
  capabilities: ['GET', '/api/capabilities', 'items', true]
}
const fields = {
  home: ['id','title','hint'], definitions: ['title','description'],
  sources: ['id','name','kind'], strategies: ['strategy_id','status'],
  flows: ['flow_id','status'], tasks: ['task_id','status'],
  capabilities: ['capability_id','status']
}
// Live requests keep the server receipt. Mock handlers remain isolated.
export const commands = {
  infer: ['/api/strategy/runs', ['strategy_id','revision_no','metric_results']],
  trial: ['/api/flows/trials', ['flow_id','version']],
  trigger: ['/api/automation/runs', ['task_id','version']],
  invoke: ['/api/capabilities/calls', ['capability_id','version','flow_run_id','step_id']]
}
const nonempty = v => typeof v === 'string' && v.trim().length > 0
const positive = v => Number.isInteger(v) && v > 0
function validateCommand(name, input) {
  const keys = ['operation_id','trace_id', ...commands[name][1]]
  for (const key of keys) {
    const value = input?.[key]
    if (key === 'metric_results') {
      if (!Array.isArray(value) || !value.length ||
          !value.every(r => nonempty(r?.request_id) && positive(r?.caliber_version)) ||
          new Set(value.map(r=>r.request_id)).size !== value.length)
        fail(422,'INVALID_METRICS')
    } else if (['version','revision_no'].includes(key) ? !positive(value) : !nonempty(value)) {
      fail(422,'INVALID_FIELD')
    }
  }
}
function fail(status,code) {
  throw Object.assign(new Error(code),{status,code})
}
function validate(name,rows) {
  if (!Array.isArray(rows)) fail(502,'INVALID_RESPONSE')
  for (const row of rows) {
    if (!fields[name].every(key => typeof row?.[key] === 'string' && row[key].trim()))
      fail(502,'INVALID_RESPONSE')
    if (name === 'definitions' && (!Array.isArray(row.steps) || !row.steps.length ||
        row.steps.some(s => typeof s !== 'string' || !s.trim()))) fail(502,'INVALID_RESPONSE')
    const version = name === 'strategies' ? 'revision_no' : 'version'
    if (['strategies','flows','capabilities'].includes(name) &&
        (!Number.isInteger(row[version]) || row[version]<1)) fail(502,'INVALID_VERSION')
  }
  if (name === 'home' && new Set(rows.map(r=>r.id)).size !== rows.length)
    fail(502,'DUPLICATE_ENTRY')
  return rows
}

// Tests supply a transport explicitly. No query string, storage or network fallback.
export function createWorkspace({mock=false,handler}={}) {
  if (mock && typeof handler !== 'function') fail(500,'MOCK_HANDLER_REQUIRED')
  async function load(name, input) {
    const command = Object.hasOwn(commands,name)
    const [method,path,key,live] = command ? ['POST',commands[name][0],null,false] : operations[name]
    if(!mock && command){
      if(name!=='infer'||input?.strategy_id)validateCommand(name,input)
      return coordination(path,input)
    }
    if (!mock && !live) fail(501,'NOT_CONNECTED')
    if (command) validateCommand(name,input)
    let response
    try {
      response = mock ? await handler(name,input) : await fetch(path,{method,cache:'no-store',signal:AbortSignal.timeout(15000)})
    } catch { fail(503,'UNAVAILABLE') }
    let body
    try { body = await response.json() }
    catch { fail(response.ok ? 502 : response.status,'INVALID_RESPONSE') }
    if (!response.ok) fail(response.status,body?.error?.code || 'REQUEST_FAILED')
    if (command) {
      if (body?.operation_id !== input.operation_id || body?.trace_id !== input.trace_id ||
          body?.status !== 'simulated' || body?.executed !== false) fail(502,'INVALID_RECEIPT')
      return {...body,simulation:true}
    }
    const rows = validate(name,key ? body?.[key] : body)
    return mock ? rows.map(row=>({...row,simulation:true})) : rows
  }
  return Object.freeze({mock,...Object.fromEntries(Object.keys({...operations,...commands}).map(k=>[k,input=>load(k,input)]))})
}
export const workspace = createWorkspace()


export async function coordination(path,input,signal){
 const opts={cache:'no-store',signal}
 if(input){
  opts.method='POST'
  opts.headers={'Content-Type':'application/json'}
  opts.body=JSON.stringify({operation_id:crypto.randomUUID(),trace_id:crypto.randomUUID(),...input})
 }
 if(['/api/coordination','/api/coordination/tasks','/api/coordination/plans','/api/strategy/metrics','/api/strategy/runs','/api/strategy/versions','/api/brain/assets'].includes(path)){
  const key='analysis-context'
  if(!localStorage.getItem(key))localStorage.setItem(key,Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join(''))
  opts.headers={...opts.headers,'X-Analysis-Context':localStorage.getItem(key)}
 }
 let response
 try{response=await fetch(path,opts)}
 catch{throw Error('服务连接中断，请先刷新核对回执，避免重复执行。')}
 const result=await response.json()
 if(!response.ok)throw Error(result.error?.message||'请求失败')
 return result
}
