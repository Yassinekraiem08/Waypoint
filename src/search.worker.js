import { buildGraph } from './engine/index.js'
import { createPlanner } from './planner.js'

let plan
self.onmessage = ({ data }) => {
  const { serial, init } = data
  try {
    if (init) {
      plan = createPlanner(buildGraph(init))
      return
    }
    self.postMessage({ serial, ...plan(data) })
  } catch (error) {
    self.postMessage({ serial, error: error.message })
  }
}
