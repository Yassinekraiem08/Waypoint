import { distance, checkIndex, follow, Stats } from './graph.js'
import { MinQueue } from './heap.js'

// D* Lite (Koenig & Likhachev, 2002). Work backwards from the goal.
// g is the last settled cost to the goal. rhs is the cost suggested by
// the best adjacent vertex. Only vertices where these disagree need work.
export class DStarLite {
  constructor(graph, start, goal) {
    checkIndex(graph.nodes, start)
    checkIndex(graph.nodes, goal)
    const n = graph.nodes.length
    this.graph = graph
    this.start = start
    this.goal = goal
    this.km = 0
    this.blocked = new Set()
    this.open = new MinQueue(n)
    this.g = new Float64Array(n).fill(Infinity)
    this.rhs = new Float64Array(n).fill(Infinity)
    this.next = new Int32Array(n).fill(-1)
    this.rhs[goal] = 0
    this.open.set(goal, this.key(goal, 0), 0)
  }

  key(id, cost) {
    const { nodes } = this.graph
    return cost + distance(nodes[id], nodes[this.start]) + this.km
  }

  update(id) {
    if (id !== this.goal) {
      let best = Infinity, next = -1
      for (const edge of this.graph.adj[id]) {
        if (this.blocked.has(edge.key)) continue
        const via = edge.weight + this.g[edge.to]
        if (via < best) {
          best = via
          next = edge.to
        }
      }
      this.rhs[id] = best
      this.next[id] = next
    }
    if (this.g[id] === this.rhs[id]) {
      this.open.delete(id)
    } else {
      const cost = Math.min(this.g[id], this.rhs[id])
      this.open.set(id, this.key(id, cost), cost)
    }
  }

  // blocked is a full snapshot. Changes in either direction affect both
  // ends of an undirected segment. Copy so callers can reuse their Set.
  applyChanges(blocked) {
    const touched = new Set()
    const collect = (a, b) => {
      for (const key of a) {
        if (b.has(key)) continue
        const [u, v] = key.split(':').map(Number)
        checkIndex(this.graph.nodes, u)
        checkIndex(this.graph.nodes, v)
        touched.add(u)
        touched.add(v)
      }
    }
    collect(this.blocked, blocked)
    collect(blocked, this.blocked)
    this.blocked = new Set(blocked)
    for (const id of touched) this.update(id)
  }

  run({ start = this.start, blocked = new Set(), trace = true } = {}) {
    checkIndex(this.graph.nodes, start)
    const { nodes, adj } = this.graph
    if (start !== this.start) {
      // Old priorities are lower bounds after moving the start. Repair
      // those lazily when they reach the head of the queue.
      this.km += distance(nodes[this.start], nodes[start])
      this.start = start
    }
    this.applyChanges(blocked)
    const stats = new Stats(trace)
    const { open, rhs, g } = this
    // Include ties to avoid missing an invalidated path when sums along
    // collinear streets accumulate a few nanometers of roundoff.
    while (open.size && (g[start] !== rhs[start] || open.min <= g[start] + this.km + 1e-8)) {
      const id = open.first
      const cost = Math.min(g[id], rhs[id])
      const key = this.key(id, cost)
      if (open.min < key) {
        open.set(id, key, cost)
        continue
      }
      stats.expand(id, this.next[id], open.size)
      open.pop()
      if (g[id] > rhs[id]) {
        g[id] = rhs[id]
      } else {
        // A formerly cheap edge got more expensive. Invalidate affected
        // estimates before allowing an alternative path to settle.
        g[id] = Infinity
        this.update(id)
      }
      for (const edge of adj[id]) {
        if (!this.blocked.has(edge.key)) this.update(edge.to)
      }
    }
    const path = g[start] < Infinity ? follow(this.next, start) : []
    return stats.finish(this.graph, path, open.size)
  }
}
