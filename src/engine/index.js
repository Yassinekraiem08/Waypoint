import { distance, checkIndex, follow, Stats } from './graph.js'
import { MinQueue } from './heap.js'
import { DStarLite } from './dstar.js'

export { buildGraph, distance, edgeKey } from './graph.js'
export { DStarLite }

function traverse(graph, start, goal, depthFirst, blocked, stats) {
  const parent = new Int32Array(graph.nodes.length).fill(-1)
  const state = new Uint8Array(graph.nodes.length) // unseen, pending, expanded
  const pending = [start]
  let head = 0, frontier = 1
  state[start] = 1
  while (head < pending.length) {
    const u = depthFirst ? pending.pop() : pending[head++]
    if (state[u] === 2) continue
    state[u] = 2
    stats.expand(u, parent[u], frontier--)
    if (u === goal) return stats.finish(graph, follow(parent, goal).reverse())
    for (const { to, key } of graph.adj[u]) {
      if (state[to] === 2 || blocked.has(key)) continue
      // DFS must follow the deepest prefix, even when an ancestor already
      // queued this vertex. Count it once and skip older copies on pop.
      if (state[to] === 1 && !depthFirst) continue
      if (state[to] === 0) frontier++
      state[to] = 1
      parent[to] = u
      pending.push(to)
    }
  }
  return stats.finish(graph, [])
}

function bestFirst(graph, start, goal, id, blocked, weight, stats) {
  const { nodes, adj } = graph
  const open = new MinQueue(nodes.length)
  const parent = new Int32Array(nodes.length).fill(-1)
  const g = new Float64Array(nodes.length).fill(Infinity)
  g[start] = 0
  open.set(start, 0)
  while (open.size) {
    const u = open.pop()
    stats.expand(u, parent[u], open.size + 1)
    if (u === goal) return stats.finish(graph, follow(parent, goal).reverse())
    for (const edge of adj[u]) {
      const v = edge.to
      const candidate = g[u] + edge.weight
      if (candidate >= g[v] || blocked.has(edge.key)) continue
      if (id === 'greedy' && g[v] < Infinity) continue
      g[v] = candidate
      parent[v] = u
      const h = id === 'dijkstra' ? 0 : distance(nodes[v], nodes[goal])
      // An inflated heuristic may be inconsistent. Permit reopening a
      // previously expanded vertex when we find a cheaper prefix.
      const key = id === 'greedy' ? h : candidate + weight * h
      open.set(v, key, h)
    }
  }
  return stats.finish(graph, [])
}

function bidirectional(graph, start, goal, blocked, stats) {
  const n = graph.nodes.length
  const side = (root) => {
    const open = new MinQueue(n)
    const g = new Float64Array(n).fill(Infinity)
    const parent = new Int32Array(n).fill(-1)
    open.set(root, 0)
    g[root] = 0
    return { open, g, parent }
  }
  const forward = side(start)
  const reverse = side(goal)
  let best = Infinity, meeting = -1
  // The first intersection may be suboptimal. Stop only when every
  // unsettled pair of frontiers costs at least the best complete path.
  while (forward.open.min + reverse.open.min < best) {
    const fromStart = forward.open.min <= reverse.open.min
    const a = fromStart ? forward : reverse
    const b = fromStart ? reverse : forward
    const u = a.open.pop()
    stats.expand(u, a.parent[u], a.open.size + b.open.size + 1)
    for (const edge of graph.adj[u]) {
      const v = edge.to
      const candidate = a.g[u] + edge.weight
      if (candidate >= a.g[v] || blocked.has(edge.key)) continue
      a.g[v] = candidate
      a.parent[v] = u
      a.open.set(v, candidate)
      if (candidate + b.g[v] < best) {
        best = candidate + b.g[v]
        meeting = v
      }
    }
  }
  const path = meeting === -1 ? [] : follow(forward.parent, meeting).reverse()
    .concat(follow(reverse.parent, meeting).slice(1))
  return stats.finish(graph, path, forward.open.size + reverse.open.size)
}

// The pure one-shot interface starts every algorithm from scratch.
// Reuse a DStarLite instance across edits for incremental repair.
export function search(graph, start, goal, id, { blocked = new Set(), weight = 1.5, trace = true } = {}) {
  checkIndex(graph.nodes, start)
  checkIndex(graph.nodes, goal)
  const stats = new Stats(trace)
  switch (id) {
    case 'dstar':
      return new DStarLite(graph, start, goal).run({ blocked, trace })
    case 'bfs':
    case 'dfs':
      return traverse(graph, start, goal, id === 'dfs', blocked, stats)
    case 'bidirectional':
      if (start === goal) {
        stats.expand(start, -1, 1)
        return stats.finish(graph, [start])
      }
      return bidirectional(graph, start, goal, blocked, stats)
    case 'weighted':
      if (!Number.isFinite(weight) || weight < 1) throw new RangeError('Weight must be at least 1')
      return bestFirst(graph, start, goal, id, blocked, weight, stats)
    case 'greedy':
    case 'dijkstra':
    case 'astar':
      return bestFirst(graph, start, goal, id, blocked, 1, stats)
    default:
      throw new RangeError('Unknown search algorithm ' + id)
  }
}
