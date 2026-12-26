const links = new Map([
  ['ingest','数据接入.html'], ['data','数据对象管理.html'], ['business','业务对象管理.html'],
  ['metric','模型目录.html#metric'], ['model','模型目录.html#business'],
  ['graph','知识图谱.html#manage'], ['strategy','策略共建页.html']
])
export function routeFor(id) {
  if (!links.has(id)) throw new Error('入口未登记')
  return links.get(id)
}
export function navigate(id) {
  const file = routeFor(id)
  if (parent === window) location.href = id === 'strategy' ? '/#policy' : file
  else parent.postMessage({type:'brain-route', file}, location.origin)
}
