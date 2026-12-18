import assert from 'node:assert/strict'

export const algorithms = [
  'astar',
  'dijkstra',
  'bidirectional',
  'greedy',
  'weighted',
  'bfs',
  'dfs',
  'dstar',
]

export function makeRandom(seed) {
  // xorshift32. The upper bound is exclusive.
  assert.ok(seed >>> 0)
  return (bound) => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return Math.floor(((seed >>> 0) / 2 ** 32) * bound)
  }
}

export function samplePairs(component, count, random) {
  assert.ok(component.length * (component.length - 1) >= count)
  const pairs = []
  const seen = new Set()
  while (pairs.length < count) {
    const start = component[random(component.length)]
    const goal = component[random(component.length)]
    const key = start + ':' + goal
    if (start === goal || seen.has(key)) continue
    pairs.push([start, goal])
    seen.add(key)
  }
  return pairs
}

const sorted = (values) => values.sort((a, b) => a - b)
const median = (values) => {
  sorted(values)
  const mid = values.length >> 1
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
}
export const round = (n) => Number(n.toFixed(6))

function stats(rows) {
  const ms = sorted(rows.map((r) => r.ms))
  return {
    medianExpanded: median(rows.map((r) => r.expanded)),
    medianMs: round(median(ms)),
    p95Ms: ms[Math.ceil(ms.length * 0.95) - 1],
  }
}

export function summarize({ seed, cities, environment, rows }) {
  const cases = rows.filter((row) => row.closure)
  const closures = cases.map((row) => row.closure)
  const totalMs = (row, id) => row.runs[id].ms + row.closure[id].ms
  const astarSavings = rows.map((row) => 1 - row.runs.astar.expanded / row.runs.dijkstra.expanded)
  const unreachable = closures.filter((c) => c.optimumM === null).length
  return {
    seed,
    routes: rows.length,
    runs: rows.length * algorithms.length,
    cities,
    algorithms: algorithms.map((id) => {
      const runs = rows.map((row) => row.runs[id])
      return {
        id,
        runs: runs.length,
        optimal: runs.filter((r) => r.optimal).length,
        ...stats(runs),
        medianDistanceM: round(median(runs.map((r) => r.distanceM))),
        medianFrontier: median(runs.map((r) => r.frontier)),
        medianStretch: round(median(rows.map((r) => r.runs[id].distanceM / r.optimumM))),
      }
    }),
    astarVsDijkstra: {
      fewerExpansions: astarSavings.filter((value) => value > 0).length,
      medianReduction: round(median(astarSavings)),
    },
    closures: {
      cases: closures.length,
      reachable: closures.length - unreachable,
      unreachable,
      dstar: {
        ...stats(closures.map((c) => c.dstar)),
        medianTotalMs: round(median(cases.map((row) => totalMs(row, 'dstar')))),
      },
      astar: {
        ...stats(closures.map((c) => c.astar)),
        medianTotalMs: round(median(cases.map((row) => totalMs(row, 'astar')))),
      },
      dstarFewerExpansions: closures.filter((c) => c.dstar.expanded < c.astar.expanded).length,
      dstarFaster: closures.filter((c) => c.dstar.ms < c.astar.ms).length,
      dstarFasterIncludingInitial: cases.filter((row) => totalMs(row, 'dstar') < totalMs(row, 'astar'))
        .length,
    },
    environment,
  }
}
