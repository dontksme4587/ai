import {routeFor, navigate} from '../router/brain.js'

export function step({id,title,hint}) {
  const node = document.createElement('button')
  node.dataset.href = routeFor(id)
  node.dataset.step = id
  const label = document.createElement('b')
  const note = document.createElement('small')
  label.textContent = title
  note.textContent = hint
  node.append(label,note)
  node.onclick = () => navigate(id)
  return node
}
