import {workspace} from '/_ui/services/workspace.js'
import {showResource} from '/_ui/stores/resource.js'

function summaries(rows) {
  const list = document.createDocumentFragment()
  for (const row of rows) {
    const box = document.createElement('details')
    const title = document.createElement('summary')
    const description = document.createElement('p')
    title.textContent = row.title
    description.textContent = row.description
    box.append(title, description, row.steps.join(' → '))
    list.append(box)
  }
  return list
}
showResource(document.querySelector('#flows'), workspace.definitions, summaries, '暂无标准流程')
