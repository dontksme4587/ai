import {workspace} from '/_ui/services/workspace.js'
import {showResource} from '/_ui/stores/resource.js'
import {stages} from '/_ui/layouts/home.js'

showResource(document.querySelector('#steps'), workspace.home, stages, '暂无可用入口')
