// The six presets never contact these services. The optional live mode is for
// occasional, user-initiated lookups only. Point high-volume deployments at
// dedicated instances. https://github.com/komoot/photon#demo-server
const geocoder = 'https://photon.komoot.io/api/'
const overpass = 'https://overpass.private.coffee/api/interpreter'
const places = new Map()
const areas = new Map()
let nextSearch = 0

function save(cache, limit, key, value) {
  if (cache.size >= limit) cache.delete(cache.keys().next().value)
  cache.set(key, value)
  return value
}

async function request(url, signal, timeoutMs, body) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  signal?.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(cancel, timeoutMs)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      method: body ? 'POST' : 'GET',
      headers: {
        'User-Agent': 'Waypoint/1.0 (+https://github.com/Yassinekraiem08/Map-pathfinding-visualizer)',
      },
      body,
      credentials: 'omit',
    })
    if (response.status === 429) throw new Error('Live maps are busy. Try a preset or wait a minute.')
    if (!response.ok) throw new Error('Live maps unavailable. Try a preset or retry later.')
    const data = await response.json()
    controller.signal.throwIfAborted()
    return data
  } catch (error) {
    signal?.throwIfAborted()
    if (controller.signal.aborted)
      throw new Error('Live request timed out. Try a preset or retry later.')
    if (error instanceof TypeError || error instanceof SyntaxError) {
      throw new Error('Could not load live data. Try a preset or check your connection.')
    }
    throw error
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

function validCenter(point) {
  return (
    Array.isArray(point) &&
    Number.isFinite(point[0]) &&
    Math.abs(point[0]) <= 180 &&
    Number.isFinite(point[1]) &&
    Math.abs(point[1]) <= 85
  )
}

// Call on form submission, never on each keystroke. Cache only in this tab.
export async function findArea(query, signal) {
  signal?.throwIfAborted()
  const q = query.trim().replace(/\s+/g, ' ')
  if (!q) return []
  const key = q.toLowerCase()
  if (places.has(key)) return places.get(key)
  if (Date.now() < nextSearch) throw new Error('Please wait a second before searching again.')
  nextSearch = Date.now() + 1100
  const params = new URLSearchParams({ q, lang: 'en', limit: '5' })
  const data = await request(geocoder + '?' + params, signal, 9000)
  if (!Array.isArray(data?.features)) throw new Error('Place search is unavailable. Try a preset.')
  const results = []
  for (const feature of data.features) {
    const center = feature?.geometry?.coordinates
    const p = feature?.properties
    if (!validCenter(center) || !p) continue
    const parts = [p.name || p.street, p.city, p.state, p.country].filter(
      (x) => typeof x === 'string' && x,
    )
    const name = [...new Set(parts)].join(', ')
    if (name) results.push({ name, center: center.slice(0, 2) })
  }
  return save(places, 24, key, results)
}

// Match the static extracts. Ignore vehicle restrictions like one-way tags
// because the teaching graph is undirected. Shared OSM IDs, not coordinates,
// determine intersections so an overpass doesn't connect to the road below.
const highway =
  '^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^(unclassified|residential|living_street|road)$'
const allowed = new RegExp(highway)

export function streetGraph(ways, bbox) {
  const [west, south, east, north] = bbox
  const points = new Map()
  const links = new Map()
  for (const way of ways) {
    const tags = way?.tags
    if (!allowed.test(tags?.highway) || tags.area === 'yes' || ['no', 'private'].includes(tags.access))
      continue
    if (!Array.isArray(way.nodes) || !Array.isArray(way.geometry)) continue
    const name = tags['name:en'] || tags.name
    let last = null
    for (let i = 0; i < way.nodes.length; i++) {
      const id = way.nodes[i]
      const { lon, lat } = way.geometry[i] ?? {}
      // Keep only consecutive in-bounds nodes. Never bridge a clipped section.
      if (
        !Number.isSafeInteger(id) ||
        !Number.isFinite(lon) ||
        !Number.isFinite(lat) ||
        lon < west ||
        lon > east ||
        lat < south ||
        lat > north
      ) {
        last = null
        continue
      }
      if (!points.has(id)) points.set(id, { coords: [lon, lat], neighbors: [] })
      if (last !== null && last !== id) {
        const a = Math.min(last, id),
          b = Math.max(last, id)
        const key = a + ':' + b
        if (!links.has(key)) {
          points.get(a).neighbors.push(b)
          points.get(b).neighbors.push(a)
          links.set(key, { a, b })
        }
        if (name && typeof name === 'string') links.get(key).name = name
      }
      last = id
    }
  }

  const seen = new Set()
  let largest = []
  for (const id of points.keys()) {
    if (seen.has(id)) continue
    const group = [id]
    seen.add(id)
    for (const node of group) {
      for (const neighbor of points.get(node).neighbors) {
        if (seen.has(neighbor)) continue
        seen.add(neighbor)
        group.push(neighbor)
      }
    }
    if (group.length > largest.length) largest = group
  }
  if (largest.length < 2) throw new Error('No connected streets here. Choose another place.')
  const indices = new Map(largest.map((id, index) => [id, index]))
  const nodes = largest.map((id) => points.get(id).coords)
  const edges = [],
    labels = [],
    names = new Map()
  for (const { a, b, name } of links.values()) {
    if (!indices.has(a)) continue
    edges.push([indices.get(a), indices.get(b)])
    if (name && !names.has(name)) names.set(name, names.size)
    labels.push(names.get(name) ?? -1)
  }
  return { nodes, edges, labels, names: [...names.keys()], bbox }
}

// One Overpass query for a ~4 km square around the selected search result.
// Endpoints, road closures and subsequent comparisons use the graph locally.
export async function loadArea(center, signal) {
  signal?.throwIfAborted()
  if (!validCenter(center)) throw new Error('Choose an area within the map.')
  const [lon, lat] = center
  const dy = 2 / 111.195,
    dx = dy / Math.cos((lat * Math.PI) / 180)
  const bbox = [
    Math.max(-180, lon - dx),
    Math.max(-85, lat - dy),
    Math.min(180, lon + dx),
    Math.min(85, lat + dy),
  ].map((n) => +n.toFixed(6))
  const [west, south, east, north] = bbox
  const key = bbox.join(',')
  if (areas.has(key)) return areas.get(key)
  const query = `[out:json][timeout:15];
    way["highway"~"${highway}"]["area"!="yes"]["access"!~"^(private|no)$"]
       (${south},${west},${north},${east});
    out geom;`
  const data = await request(overpass, signal, 6000, new URLSearchParams({ data: query }))
  if (data?.remark || !Array.isArray(data?.elements)) {
    throw new Error('The road network is unavailable. Try another place or a preset.')
  }
  return save(areas, 3, key, streetGraph(data.elements, bbox))
}
