import {samples} from '../data/workspace.js'
export function scenario(mode='ready') {
  return async (name,input) => {
    if (mode==='loading') await new Promise(resolve=>setTimeout(resolve,300))
    if (mode==='error' || mode==='forbidden') {
      const denied = mode==='forbidden'
      return Response.json({error:{code:denied?'FORBIDDEN':'UNAVAILABLE'}},{status:denied?403:503})
    }
    if (mode==='invalid') return Response.json({items:[{}]})
    if (['infer','trial','trigger','invoke'].includes(name)) {
      if (mode !== 'ready') throw Error('Unsupported scenario')
      const {operation_id,trace_id} = input
      return Response.json({operation_id,trace_id,status:'simulated',executed:false})
    }
    if (!Object.hasOwn(samples,name)) throw Error('Unknown mock operation')
    const sample = samples[name]
    if (mode==='empty') return Response.json(Array.isArray(sample)?[]:{[Object.keys(sample)[0]]:[]})
    if (!['loading','ready'].includes(mode)) throw Error('Unknown mock state')
    return Response.json(sample)
  }
}
