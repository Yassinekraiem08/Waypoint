import { search, DStarLite } from './engine/index.js'

// Keep the reverse tree current even when a different algorithm is showing.
// Switching the UI to D* Lite can then reveal the actual last repair.
export function createPlanner(graph) {
  let session
  return ({ a, b, algos, blocked: keys, weight, reset }) => {
    const key = [a, b, reset].join('/')
    if (session?.key !== key) session = { key }
    const blocked = new Set(keys)
    const signature = keys.join(',')
    const results = algos.map((id) => {
      if (id === 'dstar') return null
      const t = performance.now()
      const run = search(graph, a, b, id, { blocked, weight, trace: true })
      return { ...run, id, elapsed: performance.now() - t, repair: false }
    })
    if (session.signature !== signature) {
      const repair = Boolean(session.dstar)
      const t = performance.now()
      session.dstar ??= new DStarLite(graph, a, b)
      const run = session.dstar.run({ blocked, trace: true })
      session.previous = { ...run, id: 'dstar', elapsed: performance.now() - t, repair }
      session.signature = signature
    }
    const displayed = results.map((r) => r ?? session.previous)
    const shortest =
      displayed.find((r) => ['dijkstra', 'bidirectional', 'astar'].includes(r.id))?.distance ??
      search(graph, a, b, 'dijkstra', { blocked, trace: false }).distance
    return { results: displayed, shortest }
  }
}
