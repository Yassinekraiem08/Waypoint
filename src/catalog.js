import { gunzipSync, strFromU8 } from 'fflate'
import { distance, edgeKey } from './engine/graph.js'
export const REPO = 'https://github.com/Yassinekraiem08/Map-pathfinding-visualizer'
export const algorithms = {
  astar: ['A*', 'Balances distance traveled with a straight-line estimate to the destination.'],
  dijkstra: ['Dijkstra', 'Always expands the nearest unsettled point. Finds the shortest route.'],
  bidirectional: [
    'Bidirectional Dijkstra',
    'Works from both ends until no shorter connection is possible.',
  ],
  greedy: [
    'Greedy best-first',
    'Heads for the destination, ignoring distance already traveled. Can take detours.',
  ],
  weighted: [
    'Weighted A*',
    'Gives the estimate extra weight. May trade a longer route for fewer expansions.',
  ],
  dstar: ['D* Lite', 'Searches backward from the goal and reuses previous work when roads change.'],
  bfs: ['Breadth-first', 'Minimizes the number of street segments, regardless of their length.'],
  dfs: ['Depth-first', 'Follows one branch at a time. Can take a very long detour.'],
}
export const colors = ['#0876ff', '#8a50eb', '#009976', '#ed721a']
export const cities = {
  nyc: {
    name: 'New York City',
    country: 'United States',
    a: ['City Hall', -74.0063, 40.7137],
    b: ['Brooklyn Heights', -73.9936, 40.6947],
  },
  london: {
    name: 'London',
    country: 'United Kingdom',
    a: ['Trafalgar Square', -0.1278, 51.5078],
    b: ['Borough Market', -0.091, 51.505],
  },
  paris: {
    name: 'Paris',
    country: 'France',
    a: ['Place de la Concorde', 2.3212, 48.8656],
    b: ['Place de la Bastille', 2.369, 48.853],
  },
  tokyo: {
    name: 'Tokyo',
    country: 'Japan',
    a: ['Tokyo Station', 139.7654, 35.6812],
    b: ['Tsukiji Market', 139.771, 35.6667],
  },
  sf: {
    name: 'San Francisco',
    country: 'United States',
    a: ['Alamo Square', -122.4345, 37.7763],
    b: ['Union Square', -122.4074, 37.788],
  },
  tunis: {
    name: 'Tunis',
    country: 'Tunisia',
    a: ['Place de la Kasbah', 10.1697, 36.7974],
    b: ['Tunis Marine', 10.1916, 36.7999],
  },
}
export const km = (d) =>
  !Number.isFinite(d) ? 'No route' : d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(2) + ' km'
export const count = (n) => n.toLocaleString('en-US')
export const ms = (t) => (t < 0.1 ? '<0.1 ms' : t.toFixed(1) + ' ms')
export async function readData(url, signal) {
  const res = await fetch(url, { signal })
  if (!res.ok) throw Error('Could not load ' + url)
  const bytes = new Uint8Array(await res.arrayBuffer())
  return JSON.parse(strFromU8(bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes))
}
export function prepare(data) {
  const namesByNode = new Map(),
    edgeIds = new Map(),
    named = new Map()
  data.edges.forEach(([a, b], idx) => {
    edgeIds.set(edgeKey(a, b), idx)
    const name = data.names[data.labels[idx]]
    if (!name) return
    if (!named.has(name)) named.set(name, [])
    named.get(name).push(idx)
    if (!namesByNode.has(a)) namesByNode.set(a, name)
    if (!namesByNode.has(b)) namesByNode.set(b, name)
  })
  return { ...data, namesByNode, edgeIds, named }
}
export function nearest(data, pos, ids) {
  let best = Infinity,
    idx = -1
  const scale = Math.cos((pos[1] * Math.PI) / 180)
  const inspect = (i) => {
    const [x, y] = data.nodes[i]
    const score = ((x - pos[0]) * scale) ** 2 + (y - pos[1]) ** 2
    if (score < best) {
      best = score
      idx = i
    }
  }
  if (ids) ids.forEach(inspect)
  else for (let i = 0; i < data.nodes.length; i++) inspect(i)
  return {
    id: idx,
    name: data.namesByNode.get(idx) || 'Map point',
    meters: distance(pos, data.nodes[idx]),
  }
}
export function preset(data, p) {
  const [name, ...pos] = p
  return { ...nearest(data, pos), name }
}
export function closedEdges(data, closed) {
  return closed.flatMap((c) => c.ids).map((i) => edgeKey(...data.edges[i]))
}
export function segment(data, id) {
  return { name: data.names[data.labels[id]] || 'Road segment', ids: [id] }
}
export function detour(data, route, city) {
  if (
    city === 'nyc' &&
    data.named.has('Brooklyn Bridge') &&
    data.named
      .get('Brooklyn Bridge')
      .some((i) => route?.some((v, j) => j > 0 && data.edgeIds.get(edgeKey(v, route[j - 1])) === i))
  ) {
    return { name: 'Brooklyn Bridge', ids: data.named.get('Brooklyn Bridge') }
  }
  if (!(route?.length > 1)) return null
  const j = Math.floor(route.length / 2)
  return segment(data, data.edgeIds.get(edgeKey(route[j], route[j - 1])))
}
