import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlanner } from '../src/planner.js'
import { buildGraph, edgeKey } from '../src/engine/index.js'

const graph = buildGraph({
  nodes: [
    [0, 0],
    [1, 0],
    [2, 0],
    [1, 1],
  ],
  edges: [
    [0, 1],
    [1, 2],
    [0, 3],
    [3, 2],
  ],
})
const base = { a: 0, b: 2, algos: ['astar'], weight: 1.5, reset: 0, blocked: [] }
const blocked = [edgeKey(1, 2)]
test('D* Lite reflects every network change between comparisons', () => {
  const plan = createPlanner(graph)
  plan(base)
  plan({ ...base, blocked })
  const repair = plan({ ...base, algos: ['dstar'], blocked }).results[0]
  assert.equal(repair.repair, true)
  assert.deepEqual(repair.path, [0, 3, 2])
  plan(base)
  const restored = plan({ ...base, algos: ['dstar'] }).results[0]
  assert.equal(restored.repair, true)
  assert.deepEqual(restored.path, [0, 1, 2])
  const reset = plan({ ...base, algos: ['dstar'], reset: 1 }).results[0]
  assert.equal(reset.repair, false)
})
test('expansion numbers account for bidirectional roots and reverse repairs', () => {
  const plan = createPlanner(graph)
  const algos = ['dstar', 'bidirectional', 'astar']
  for (const r of [plan({ ...base, algos }), plan({ ...base, algos, blocked })]) {
    for (const row of r.results) {
      for (const [, child, step] of row.tree) assert.equal(row.visited[step - 1], child)
    }
  }
})
