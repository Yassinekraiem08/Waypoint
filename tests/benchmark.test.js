import assert from 'node:assert/strict'
import { test } from 'node:test'
import { edgeKey, buildGraph, search } from '../src/engine/index.js'
import {
  largestComponent,
  minHops,
  referenceGraph,
  shortest,
  validate,
} from '../scripts/benchmark-reference.mjs'
import { algorithms, makeRandom, samplePairs, summarize } from '../scripts/benchmark-stats.mjs'

// Two hops via 1, three shorter edges along the equator via 2 and 3.
// Vertex 5 is disconnected. The only bridge to vertex 6 is 4–6.
const raw = {
  nodes: [
    [0, 0],
    [1, 1],
    [0.3, 0],
    [0.6, 0],
    [1, 0],
    [2, 2],
    [1, 0.1],
  ],
  edges: [
    [0, 1],
    [1, 4],
    [0, 2],
    [2, 3],
    [3, 4],
    [4, 6],
  ],
}
const ref = referenceGraph(raw)
const graph = buildGraph(raw)
const pair = { start: 0, goal: 4, optimum: shortest(ref, 0, 4), hops: minHops(ref, 0, 4) }

test('the reference distinguishes the fewest edges from the shortest distance', () => {
  assert.ok(Math.abs(pair.optimum - 111195.08) < 0.01)
  assert.equal(pair.hops, 2)
  assert.ok(shortest(ref, 0, 4, [3, 2]) > 2 * pair.optimum)
  assert.equal(shortest(ref, 2, 2), 0)
  assert.equal(minHops(ref, 3, 3), 0)
})

test('the reference takes the short arc across the date line', () => {
  const adj = referenceGraph({
    nodes: [
      [179.5, 0],
      [-179.5, 0],
    ],
    edges: [[0, 1]],
  })
  assert.ok(Math.abs(shortest(adj, 0, 1) - pair.optimum) <= 1e-5)
})

test('unreachable vertices are excluded when sampling', () => {
  assert.deepEqual(largestComponent(ref).sort(), [0, 1, 2, 3, 4, 6])
  assert.equal(minHops(ref, 0, 5), Infinity)
  assert.equal(shortest(ref, 5, 0), Infinity)
  assert.equal(shortest(ref, 0, 6, [6, 4]), Infinity)
})

for (const id of algorithms) {
  test(`validate ${id} before and after a disconnection`, () => {
    validate(ref, pair, id, search(graph, pair.start, pair.goal, id, { trace: false }))
    const closure = { start: 0, goal: 6, optimum: Infinity, edge: [4, 6] }
    const blocked = new Set([edgeKey(6, 4)])
    validate(ref, closure, id, search(graph, 0, 6, id, { blocked, trace: false }))
  })
}

test('validation rejects a path that is legal but wrong for the algorithm', () => {
  const longer = search(graph, 0, 4, 'bfs')
  const shorter = search(graph, 0, 4, 'astar')
  assert.equal(validate(ref, pair, 'bfs', longer), false)
  assert.throws(() => validate(ref, pair, 'astar', longer), /expected/)
  assert.throws(() => validate(ref, pair, 'weighted', longer), /outside/)
  assert.throws(() => validate(ref, pair, 'bfs', shorter), /minimum hop/)
})

test('validation catches illegal routes and inaccurate measurements', () => {
  const result = search(graph, 0, 4, 'astar')
  const check = (patch, edge) => validate(ref, { ...pair, edge }, 'astar', { ...result, ...patch })
  assert.throws(() => check({ path: [0, 4] }), /missing edge/)
  assert.throws(() => check({ path: [0, 2, 0, 1, 4] }), /loop/)
  assert.throws(() => check({ distance: 0 }), /does not match/)
  assert.throws(() => check({}, [3, 2]), /closed road/)
  assert.throws(() => check({ expanded: -1 }), /expansion/)
  assert.throws(() => check({ frontier: 0.1 }), /frontier/)
})

test('seeded pairs are distinct, ordered and reproducible', () => {
  const draw = (seed) => samplePairs([5, 7, 9], 6, makeRandom(seed))
  const pairs = draw(111)
  assert.deepEqual(draw(111), pairs)
  assert.notDeepEqual(draw(112), pairs)
  assert.equal(new Set(pairs.map(String)).size, 6)
  assert.ok(pairs.every(([u, v]) => u !== v))
  assert.throws(() => samplePairs([1, 2], 3, makeRandom(42)))
})

test('aggregate timings use a midpoint median and nearest-rank p95', () => {
  const rows = Array.from({ length: 20 }, (_, i) => {
    const run = { ms: i + 1, expanded: 100, frontier: i, distanceM: 15, optimal: false }
    return {
      optimumM: 10,
      runs: Object.fromEntries(algorithms.map((id) => [id, run])),
      closure: { astar: run, dstar: run, optimumM: i ? 150 : null },
    }
  })
  const report = summarize({ rows })
  assert.equal(report.runs, 160)
  assert.equal(report.algorithms[0].medianMs, 10.5)
  assert.equal(report.algorithms[0].p95Ms, 19)
  assert.equal(report.algorithms[0].medianStretch, 1.5)
  assert.equal(report.closures.reachable, 19)
  assert.equal(report.closures.unreachable, 1)
})

test('a faster repair can still have a higher two-query cost', () => {
  const baseline = { ms: 1, expanded: 20, optimal: true, distanceM: 10, frontier: 2 }
  const runs = Object.fromEntries(algorithms.map((id) => [id, { ...baseline }]))
  runs.dstar.ms = 5
  runs.astar.expanded = 5
  const closure = {
    optimumM: 10,
    astar: baseline,
    dstar: { ...baseline, ms: 0.25, expanded: 2 },
  }
  const report = summarize({ rows: [{ runs, optimumM: 10, closure }] })
  assert.equal(report.astarVsDijkstra.medianReduction, 0.75)
  assert.equal(report.closures.dstarFaster, 1)
  assert.equal(report.closures.dstarFewerExpansions, 1)
  assert.equal(report.closures.dstarFasterIncludingInitial, 0)
  assert.equal(report.closures.dstar.medianTotalMs, 5.25)
})
