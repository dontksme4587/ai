export async function showResource(root, load, render, empty) {
  const retry = () => showResource(root,load,render,empty)
  root.dataset.state = 'loading'
  root.textContent = '正在加载…'
  try {
    const rows = await load()
    if (!rows.length) {
      root.dataset.state = 'empty'
      root.textContent = empty
      return
    }
    root.replaceChildren(render(rows))
    root.dataset.state = 'ready'
  } catch (err) {
    const denied = [401,403].includes(err.status)
    root.dataset.state = denied ? 'forbidden' : 'error'
    root.textContent = denied ? '无权限访问，请联系管理员。' : '加载失败，请检查服务。'
    const button = document.createElement('button')
    button.textContent = '重试'
    button.onclick = retry
    root.append(button)
  }
}
