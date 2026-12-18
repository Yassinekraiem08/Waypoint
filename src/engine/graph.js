const RAD = Math.PI / 180
const RADIUS = 6371008.8 // Mean Earth radius, in meters

export function distance(a, b) {
  const dy = Math.sin((b[1] - a[1]) * RAD / 2)
  const dx = Math.sin((b[0] - a[0]) * RAD / 2)
  const h = dy * dy + dx * dx * Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD)
  return 2 * RADIUS * Math.asin(Math.sqrt(Math.min(1, h)))
}

export function edgeKey(a, b) {
  return a < b ? a + ':' + b : b + ':' + a
}

export function checkIndex(nodes, id) {
  if (!Number.isInteger(id) || id < 0 || id >= nodes.length) {
    throw new RangeError('Unknown road node ' + id)
  }
}

export function buildGraph({ nodes, edges }) {
  const adj = nodes.map(([lon, lat]) => {
    if (!(Number.isFinite(lon) && Math.abs(lon) <= 180 && Number.isFinite(lat) && Math.abs(lat) <= 90)) {
      throw new RangeError('Expected longitude, latitude in degrees')
    }
    return []
  })
  for (const [a, b] of edges) {
    checkIndex(nodes, a)
    checkIndex(nodes, b)
    if (a === b) continue
    // D* Lite needs strictly positive costs, even for coincident OSM vertices.
    const weight = Math.max(1e-6, distance(nodes[a], nodes[b]))
    const key = edgeKey(a, b)
    adj[a].push({ to: b, weight, key })
    adj[b].push({ to: a, weight, key })
  }
  return { nodes, edges, adj }
}

// Each expansion contributes a visit and, if it has a parent, a street
// segment. D* Lite can process the same point again during a repair.
export class Stats {
  constructor(trace) {
    this.trace = trace
    this.expanded = 0
    this.frontier = 0
    this.visited = []
    this.tree = []
  }

  expand(id, parent, open) {
    this.expanded++
    this.frontier = Math.max(this.frontier, open)
    if (!this.trace) return
    this.visited.push(id)
    // Some expansions have no parent, including the two bidirectional roots.
    if (parent !== -1) this.tree.push([parent, id, this.expanded])
  }

  finish(graph, path, lastOpen = 0) {
    let distance = path.length ? 0 : Infinity
    for (let i = 1; i < path.length; i++) {
      const next = path[i]
      distance += graph.adj[path[i - 1]].find(edge => edge.to === next).weight
    }
    return {
      path,
      distance,
      expanded: this.expanded,
      frontier: Math.max(this.frontier, lastOpen),
      visited: this.visited,
      tree: this.tree,
    }
  }
}

export function follow(parent, end) {
  const path = []
  for (let i = end; i !== -1; i = parent[i]) {
    if (path.length >= parent.length) throw new Error('Cyclic path')
    path.push(i)
  }
  return path
}
