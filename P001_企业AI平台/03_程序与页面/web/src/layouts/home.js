import {step} from '../components/steps.js'

export function stages(rows) {
  const grid = document.createDocumentFragment()
  for (const row of rows) {
    let stage = grid.lastElementChild
    if (row.id !== 'model' || stage?.firstElementChild.dataset.step !== 'metric') {
      stage = document.createElement('div')
      stage.className = 'stage'
      grid.append(stage)
    } else stage.classList.add('parallel')
    stage.append(step(row))
  }
  return grid
}
