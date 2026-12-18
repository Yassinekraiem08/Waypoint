import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { cpus, platform, arch } from 'node:os'
import { gzipSync, gunzipSync } from 'node:zlib'
import { buildGraph, DStarLite, edgeKey, search } from '../src/engine/index.js'
import { largestComponent, minHops, referenceGraph, shortest, validate } from './benchmark-reference.mjs'
import { algorithms, makeRandom, round, samplePairs, summarize } from './benchmark-stats.mjs'

const seed = 20261218
const ids = ['nyc', 'london', 'paris', 'tokyo', 'sf', 'tunis']
const routes = 1000
const closures = 250
const archive = 'benchmarks/runs.json.gz'
const summaryPath = 'public/benchmark.json'
const check = process.argv.includes('--check')
const saved = check && JSON.parse(gunzipSync(readFileSync(archive)))

function load(id) {
  const path = 'public/data/' + id + '.json'
  const bytes = existsSync(path) ? readFileSync(path) : gunzipSync(readFileSync(path + '.gz'))
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  return { data: JSON.parse(bytes), sha256 }
}

// Record raw timings, but do not make hardware speed a pass/fail criterion.
function timed(ref, pair, id, run) {
  const begin = performance.now()
  const result = run()
  const ms = round(performance.now() - begin)
  const optimal = validate(ref, pair, id, result)
  return {
    ms,
    expanded: result.expanded,
    frontier: result.frontier,
    distanceM: result.path.length ? round(result.distance) : null,
    hops: result.path.length ? result.path.length - 1 : null,
    optimal: optimal ?? null,
  }
}

function benchmarkPair(graph, ref, start, goal, index, closeRoad, random) {
  const optimum = shortest(ref, start, goal)
  const hops = minHops(ref, start, goal)
  assert.ok(optimum > 0 && Number.isFinite(optimum))
  const runs = {}
  const pair = { start, goal, optimum, hops }
  const options = { trace: false, weight: 1.5 }
  let planner, primary
  // Rotate which implementation goes first. Each starts fresh.
  for (let j = 0; j < algorithms.length; j++) {
    const id = algorithms[(j + index) % algorithms.length]
    runs[id] = timed(ref, pair, id, () => {
      if (id !== 'dstar') return search(graph, start, goal, id, options)
      planner = new DStarLite(graph, start, goal)
      primary = planner.run(options)
      return primary
    })
  }
  const row = { start, goal, optimumM: round(optimum), minHops: hops, runs }
  if (closeRoad) {
    const i = random(primary.path.length - 1)
    const edge = primary.path.slice(i, i + 2)
    const blocked = new Set([edgeKey(...edge)])
    const detour = shortest(ref, start, goal, edge)
    const changed = { start, goal, optimum: detour, edge }
    row.closure = { edge, optimumM: Number.isFinite(detour) ? round(detour) : null }
    for (const id of index % 2 ? ['dstar', 'astar'] : ['astar', 'dstar']) {
      row.closure[id] = timed(ref, changed, id, () =>
        id === 'dstar'
          ? planner.run({ trace: false, blocked })
          : search(graph, start, goal, 'astar', { trace: false, blocked }),
      )
    }
  }
  return row
}

function share(count, index) {
  return Math.floor(count / ids.length) + Number(index < count % ids.length)
}

function verifyRow(row, previous) {
  for (const id of algorithms) row.runs[id].ms = previous.runs[id].ms
  if (row.closure) {
    row.closure.astar.ms = previous.closure.astar.ms
    row.closure.dstar.ms = previous.closure.dstar.ms
  }
  assert.deepEqual(row, previous)
}

const results = {
  seed,
  cities: [],
  rows: [],
  environment: check
    ? saved.environment
    : {
        node: process.version,
        cpu: cpus()[0]?.model ?? 'unknown',
        platform: platform() + '-' + arch(),
      },
}

for (const [index, id] of ids.entries()) {
  const { data, sha256 } = load(id)
  const graph = buildGraph(data)
  const ref = referenceGraph(data)
  const component = largestComponent(ref)
  const pairs = samplePairs(component, share(routes, index), makeRandom(seed + index))
  const random = makeRandom(seed + 100 + index)
  results.cities.push({
    id,
    nodes: data.nodes.length,
    edges: data.edges.length,
    component: component.length,
    routes: pairs.length,
    sha256,
  })

  for (const [a, b] of pairs.slice(0, 3)) {
    for (const algo of algorithms) search(graph, a, b, algo, { trace: false, weight: 1.5 })
  }
  for (const [i, [start, goal]] of pairs.entries()) {
    try {
      const row = {
        city: id,
        ...benchmarkPair(graph, ref, start, goal, i, i < share(closures, index), random),
      }
      if (check) verifyRow(row, saved.rows[results.rows.length])
      results.rows.push(row)
    } catch (e) {
      console.error({ city: id, i, start, goal })
      throw e
    }
  }
  console.log(id, pairs.length, 'pairs checked')
}

const summary = summarize(results)
if (check) {
  assert.deepEqual(results.cities, saved.cities)
  assert.equal(results.rows.length, saved.rows.length)
  assert.equal(seed, saved.seed)
  assert.deepEqual(summary, JSON.parse(readFileSync(summaryPath)))
  console.log('Matched archived results and summary.')
} else {
  writeFileSync(archive, gzipSync(JSON.stringify(results), { level: 9 }))
  writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n')
  console.table(summary.algorithms)
  console.log(summary.closures)
}
