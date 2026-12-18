import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGraph, distance, edgeKey, search, DStarLite } from '../src/engine/index.js'
import { MinQueue } from '../src/engine/heap.js'

const algorithms = ['astar', 'dijkstra', 'bidirectional', 'dstar', 'weighted', 'greedy', 'bfs', 'dfs']
const shortest = ['astar', 'dijkstra', 'bidirectional', 'dstar']
const city = buildGraph({
  // The path via 1 uses just two edges but detours far north.
  nodes: [[0, 0], [1, 2], [0.5, 0], [1.5, 0], [2, 0], [3, 0]],
  edges: [[0, 1], [1, 4], [0, 2], [2, 3], [3, 4]],
})
const closed = (...edges) => new Set(edges.map(([a, b]) => edgeKey(a, b)))

function near(a, b) {
  assert.ok(a === b || Math.abs(a - b) < 1e-5, a + ' differs from ' + b)
}

function verifyPath(graph, result, start, goal, blocked = new Set()) {
  assert.equal(result.path.at(0), start)
  assert.equal(result.path.at(-1), goal)
  assert.equal(new Set(result.path).size, result.path.length)
  let cost = 0
  for (let i = 1; i < result.path.length; i++) {
    const a = result.path[i - 1], b = result.path[i]
    const edge = graph.adj[a].find(e => e.to === b)
    assert.ok(edge)
    assert.ok(!blocked.has(edge.key))
    cost += edge.weight
  }
  near(cost, result.distance)
}

for (const id of algorithms) {
  test(id + ' reconstructs a valid path across a cycle', () => {
    verifyPath(city, search(city, 0, 4, id), 0, 4)
  })

  test(id + ' handles an isolated vertex', () => {
    const result = search(city, 5, 4, id)
    assert.deepEqual(result.path, [])
    assert.equal(result.distance, Infinity)
  })

  test(id + ' stays put when already at the goal', () => {
    const result = search(city, 5, 5, id)
    assert.deepEqual(result.path, [5])
    assert.equal(result.distance, 0)
    assert.equal(result.expanded, 1)
  })

  test(id + ' respects a closure in both directions', () => {
    const blocked = closed([3, 2])
    for (const [s, g] of [[0, 4], [4, 0]]) {
      const result = search(city, s, g, id, { blocked })
      assert.deepEqual(result.path, [s, 1, g])
      verifyPath(city, result, s, g, blocked)
      for (const [a, b] of result.tree) assert.ok(!blocked.has(edgeKey(a, b)))
    }
  })

  test(id + ' reports a severed destination', () => {
    const result = search(city, 0, 4, id, { blocked: closed([3, 4], [1, 4]) })
    assert.deepEqual(result.path, [])
    assert.equal(result.distance, Infinity)
  })

  test(id + ' trace segments are real roads in expansion order', () => {
    const result = search(city, 0, 4, id)
    assert.equal(result.visited.length, result.expanded)
    assert.ok(result.frontier >= 1)
    let last = -1
    for (const [a, b] of result.tree) {
      assert.ok(city.adj[a].some(e => e.to === b))
      const visit = result.visited.indexOf(b, last + 1)
      assert.ok(visit > last)
      last = visit
    }
  })

  test(id + ' gives the same search without allocating a trace', () => {
    const expected = search(city, 0, 4, id)
    const actual = search(city, 0, 4, id, { trace: false })
    assert.deepEqual(actual, { ...expected, visited: [], tree: [] })
  })

  test(id + ' supports distinct colocated nodes and ignores self-loops', () => {
    const g = buildGraph({ nodes: [[1, 1], [1, 1], [2, 1]], edges: [[0, 1], [1, 1], [1, 2]] })
    const result = search(g, 0, 2, id)
    assert.deepEqual(result.path, [0, 1, 2])
    near(result.distance, distance(g.nodes[0], g.nodes[2]))
  })
}

for (const id of shortest) {
  test(id + ' chooses the shorter route even when it has more hops', () => {
    assert.deepEqual(search(city, 0, 4, id).path, [0, 2, 3, 4])
  })
}

test('BFS minimizes hops, not physical distance', () => {
  assert.deepEqual(search(city, 0, 4, 'bfs').path, [0, 1, 4])
})

test('DFS reaches an already queued neighbor from a deeper branch', () => {
  const graph = buildGraph({ nodes: city.nodes, edges: [[0, 1], [0, 2], [2, 1]] })
  assert.deepEqual(search(graph, 0, 1, 'dfs').path, [0, 2, 1])
})

test('weighted A* at weight 1 matches ordinary A* including ties', () => {
  assert.deepEqual(search(city, 0, 4, 'weighted', { weight: 1 }), search(city, 0, 4, 'astar'))
})

test('D* Lite returns a cached result without expanding further', () => {
  const planner = new DStarLite(city, 0, 4)
  const first = planner.run()
  const next = planner.run()
  assert.deepEqual(next.path, first.path)
  assert.equal(next.expanded, 0)
})

test('D* Lite reuses settled costs on closure, disconnection and reopening', () => {
  const planner = new DStarLite(city, 0, 4)
  const blocked = new Set()
  assert.deepEqual(planner.run({ blocked }).path, [0, 2, 3, 4])
  blocked.add(edgeKey(3, 2))
  assert.deepEqual(planner.run({ blocked }).path, [0, 1, 4])
  blocked.add(edgeKey(1, 4))
  assert.deepEqual(planner.run({ blocked }).path, [])
  blocked.clear()
  assert.deepEqual(planner.run({ blocked }).path, [0, 2, 3, 4])
})

test('D* Lite accepts a changed origin without discarding the goal', () => {
  const planner = new DStarLite(city, 0, 4)
  planner.run()
  assert.deepEqual(planner.run({ start: 2 }).path, [2, 3, 4])
  assert.deepEqual(planner.run({ start: 1 }).path, [1, 4])
  assert.deepEqual(planner.run({ start: 5 }).path, [])
  assert.deepEqual(planner.run({ start: 4 }).path, [4])
})

test('canonical keys distinguish different numbered roads', () => {
  assert.equal(edgeKey(20, 2), edgeKey(2, 20))
  assert.notEqual(edgeKey(1, 234), edgeKey(12, 34))
})

test('great-circle costs correctly cross the antimeridian', () => {
  near(distance([179.5, 0], [-179.5, 0]), 6371008.8 * Math.PI / 180)
  near(distance([18, 0], [18, 90]), 6371008.8 * Math.PI / 2)
  near(distance([0, 0], [180, 0]), 6371008.8 * Math.PI)
})

test('a longitude degree contracts toward the poles', () => {
  assert.ok(distance([0, 75], [1, 75]) < distance([0, 0], [1, 0]) / 3)
})

test('invalid endpoints and coordinates are rejected', () => {
  assert.throws(() => search(city, 0.2, 1, 'astar'), RangeError)
  assert.throws(() => new DStarLite(city, -1, 4), RangeError)
  assert.throws(() => buildGraph({ nodes: [[90, 91]], edges: [] }), RangeError)
  assert.throws(() => buildGraph({ nodes: [[NaN, 30]], edges: [] }), RangeError)
  assert.throws(() => buildGraph({ nodes: [[0, 0]], edges: [[0, 1]] }), RangeError)
})

test('unsupported searches fail instead of silently returning a different algorithm', () => {
  assert.throws(() => search(city, 0, 4, 'missing'), RangeError)
  for (const weight of [0.5, NaN, Infinity]) {
    assert.throws(() => search(city, 0, 4, 'weighted', { weight }), RangeError)
  }
})

test('indexed min queue supports decrease, increase, deletion and stable ties', () => {
  const q = new MinQueue(10)
  for (let i = 0; i < 10; i++) q.set(i, 10 - i)
  q.set(9, 20)
  q.set(0, 2)
  q.set(7, 2, -1)
  q.delete(6)
  q.delete(6)
  assert.equal(q.size, 9)
  assert.deepEqual(Array.from({ length: 9 }, () => q.pop()), [7, 0, 8, 5, 4, 3, 2, 1, 9])
  assert.equal(q.min, Infinity)
})

// Independent all-pairs reference for tiny generated graphs. O(n³) is
// deliberate here so the oracle shares neither frontier nor heuristic.
function floyd(graph, blocked) {
  const n = graph.nodes.length
  const d = graph.adj.map((neighbors, i) => {
    const row = new Float64Array(n).fill(Infinity)
    row[i] = 0
    for (const edge of neighbors) if (!blocked.has(edge.key)) row[edge.to] = edge.weight
    return row
  })
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j])
      }
    }
  }
  return d
}

function randomGraphs() {
  let seed = 1996
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  return Array.from({ length: 18 }, (_, i) => {
    const nodes = Array.from({ length: 12 }, () => [2 + random() / 10, i % 2 ? 0 : 49 + random() / 10])
    const edges = []
    for (let a = 0; a < nodes.length; a++) {
      for (let b = a + 1; b < nodes.length; b++) {
        if (b === a + 1 || random() < 0.15) edges.push([a, b])
      }
    }
    return buildGraph({ nodes, edges })
  })
}

test('weighted distances and approximation bounds agree with Floyd–Warshall', () => {
  for (const graph of randomGraphs()) {
    const costs = floyd(graph, new Set())
    for (let start = 0; start < costs.length; start++) {
      const goal = (start + 5) % costs.length
      for (const id of [...shortest, 'weighted']) {
        const result = search(graph, start, goal, id)
        verifyPath(graph, result, start, goal)
        if (id === 'weighted') assert.ok(result.distance <= 1.5 * costs[start][goal] + 1e-5)
        else near(result.distance, costs[start][goal])
      }
    }
  }
})

test('incremental repairs agree with Floyd–Warshall through moving starts and serial road edits', () => {
  for (const graph of randomGraphs()) {
    const goal = graph.nodes.length - 1
    const planner = new DStarLite(graph, 0, goal)
    const blocked = new Set()
    for (let i = 0; i < 3 * graph.edges.length; i++) {
      const start = i % graph.nodes.length
      const key = edgeKey(...graph.edges[i % graph.edges.length])
      if (!blocked.delete(key)) blocked.add(key)
      const result = planner.run({ start, blocked })
      const expected = floyd(graph, blocked)[start][goal]
      near(result.distance, expected)
      if (Number.isFinite(expected)) verifyPath(graph, result, start, goal, blocked)
      else assert.deepEqual(result.path, [])
    }
  }
})
