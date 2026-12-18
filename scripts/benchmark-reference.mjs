// This oracle reads the raw snapshot. It does not import the routing engine,
// its graph representation, its heap or its distance function.
import assert from 'node:assert/strict'

const R = 6371008.8
const RAD = Math.PI / 180
const EPS = 1e-5

export function referenceGraph({ nodes, edges }) {
  const xyz = nodes.map(([lon, lat]) => [
    Math.cos(lat * RAD) * Math.cos(lon * RAD),
    Math.cos(lat * RAD) * Math.sin(lon * RAD),
    Math.sin(lat * RAD),
  ])
  const adj = nodes.map(() => [])
  for (const [u, v] of edges) {
    if (u === v) continue
    const [x, y, z] = xyz[u]
    const [a, b, c] = xyz[v]
    const chord = Math.hypot(x - a, y - b, z - c)
    const cost = Math.max(1e-6, 2 * R * Math.asin(Math.min(1, chord / 2)))
    adj[u].push([v, cost])
    adj[v].push([u, cost])
  }
  return adj
}

export function largestComponent(adj) {
  const seen = new Uint8Array(adj.length)
  let largest = []
  for (let i = 0; i < adj.length; i++) {
    if (seen[i]) continue
    const component = [i]
    seen[i] = 1
    for (let head = 0; head < component.length; head++) {
      for (const [v] of adj[component[head]]) {
        if (seen[v]) continue
        seen[v] = 1
        component.push(v)
      }
    }
    if (component.length > largest.length) largest = component
  }
  return largest
}

function closed(u, v, edge) {
  return edge && ((u === edge[0] && v === edge[1]) || (u === edge[1] && v === edge[0]))
}

// Queue-based Bellman–Ford. Unlike Dijkstra, this never settles a vertex.
// Any vertex whose label improves gets another chance to relax its edges.
export function shortest(adj, start, goal, edge = null) {
  const n = adj.length
  const costs = new Float64Array(n).fill(Infinity)
  const pending = new Uint8Array(n)
  const queue = new Int32Array(n)
  let read = 0
  let write = 1
  queue[0] = start
  pending[start] = 1
  costs[start] = 0
  while (read < write) {
    const u = queue[read++ % n]
    pending[u] = 0
    if (costs[u] >= costs[goal]) continue
    for (const [v, cost] of adj[u]) {
      if (closed(u, v, edge)) continue
      const candidate = costs[u] + cost
      if (candidate >= costs[v]) continue
      costs[v] = candidate
      if (!pending[v]) {
        queue[write++ % n] = v
        pending[v] = 1
      }
    }
  }
  return costs[goal]
}

// Check minimum edge count separately: distance in meters is not BFS's goal.
export function minHops(adj, start, goal) {
  const depth = new Int32Array(adj.length).fill(-1)
  const queue = new Int32Array(adj.length)
  let size = 1
  queue[0] = start
  depth[start] = 0
  for (let i = 0; i < size; i++) {
    const u = queue[i]
    if (u === goal) return depth[u]
    for (const [v] of adj[u]) {
      if (depth[v] !== -1) continue
      queue[size++] = v
      depth[v] = depth[u] + 1
    }
  }
  return Infinity
}

const exact = new Set(['dijkstra', 'astar', 'bidirectional', 'dstar'])

export function validate(adj, pair, id, result) {
  const { start, goal, optimum, hops, edge } = pair
  const { path, distance, expanded, frontier } = result
  assert.ok(Number.isInteger(expanded) && expanded >= 0, 'invalid expansion count')
  assert.ok(Number.isInteger(frontier) && frontier >= 0, 'invalid frontier size')
  if (optimum === Infinity) {
    assert.equal(distance, Infinity, 'disconnected query should have infinite cost')
    assert.equal(path.length, 0, 'disconnected query should have no path')
    return
  }

  assert.equal(path[0], start, 'wrong start')
  assert.equal(path.at(-1), goal, 'wrong destination')
  assert.equal(new Set(path).size, path.length, 'route contains a loop')
  let length = 0
  for (let i = 1; i < path.length; i++) {
    const u = path[i - 1]
    const v = path[i]
    assert.ok(!closed(u, v, edge), 'route uses the closed road')
    const road = adj[u].find(([to]) => to === v)
    assert.ok(road, 'route contains a missing edge')
    length += road[1]
  }
  assert.ok(Math.abs(length - distance) <= EPS, 'reported distance does not match path')
  assert.ok(distance >= optimum - EPS, 'route undercuts the reference')
  const optimal = Math.abs(distance - optimum) <= EPS
  if (exact.has(id)) assert.ok(optimal, `${id}: expected ${optimum}, got ${distance}`)
  if (id === 'weighted') assert.ok(distance <= 1.5 * optimum + EPS, 'outside 1.5× bound')
  if (id === 'bfs') assert.equal(path.length - 1, hops, 'BFS missed minimum hop count')
  return optimal
}
