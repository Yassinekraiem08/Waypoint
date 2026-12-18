// Secondary live source. Generalized vector tiles do not carry OSM node IDs.
// This approximation only joins shared vertices, never crossing line interiors.
// It is deliberately separate from the six reference graphs and evaluation.
import { gunzipSync } from 'node:zlib'
import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'
import { streetGraph } from './live.js'

const provider = 'https://tiles.openfreemap.org/planet'
let release,
  until = 0
const roadTypes = {
  minor: 'residential',
  primary: 'primary',
  secondary: 'secondary',
  tertiary: 'tertiary',
  trunk: 'trunk',
  motorway: 'motorway',
}
export function layout([lon, lat]) {
  const ratio = Math.cos((lat * Math.PI) / 180)
  const z = Math.min(13, Math.floor(Math.log2((40075017 * ratio) / 3100)))
  const size = 2 ** z
  const x = Math.round(size * (lon / 360 + 0.5)),
    y = Math.round((size * (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI)) / 2)
  const h = 2 / 111.195,
    w = h / ratio
  const coords = []
  for (const i of [x - 1, x])
    for (const j of [y - 1, y]) if (i >= 0 && i < size && j >= 0 && j < size) coords.push([i, j])
  return { z, coords, bbox: [Math.max(-180, lon - w), lat - h, Math.min(180, lon + w), lat + h] }
}

export function extractTiles(layout, records) {
  const { z, bbox } = layout
  const ways = [],
    names = new Map(),
    vertices = new Map(),
    labels = [],
    points = new Map()
  const water = [],
    parks = []
  const point = ([x, y]) => {
    const key = x + ',' + y
    if (!vertices.has(key)) {
      const n = 2 ** z
      const lon = (x / n) * 360 - 180,
        lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI
      vertices.set(key, vertices.size)
      points.set(vertices.get(key), { lon: +lon.toFixed(6), lat: +lat.toFixed(6) })
    }
    return vertices.get(key)
  }
  for (const { x, y, tile } of records) {
    for (const type of [
      'transportation_name',
      'transportation',
      'place',
      'water',
      'park',
      'landcover',
    ]) {
      const layer = tile.layers[type]
      if (!layer) continue
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i),
          p = f.properties
        if (f.type === 3 && ['water', 'landcover', 'park'].includes(type)) {
          if (type === 'landcover' && !['wood', 'grass', 'forest'].includes(p.class)) continue
          const clip = (t) => Math.min(1, Math.max(0, t / f.extent))
          const rings = f.loadGeometry().map((ring) =>
            ring.map((pt) => {
              const loc = points.get(point([x + clip(pt.x), y + clip(pt.y)]))
              return [loc.lon, loc.lat]
            }),
          )
          if (type === 'water') water.push(rings)
          else parks.push(rings)
          continue
        }
        if (f.type === 3) continue
        const name = p['name:en'] || p.name
        const highway = roadTypes[p.class]
        if (type === 'transportation' && (!highway || f.type !== 2 || p.access === 'no')) continue
        if (type !== 'transportation' && !name) continue
        for (const line of f.loadGeometry()) {
          const nodes = line.map((pt) => point([x + pt.x / f.extent, y + pt.y / f.extent]))
          if (type === 'transportation_name') {
            for (const id of nodes) names.set(id, name)
          } else if (type === 'place') {
            const loc = points.get(nodes[0])
            if (loc) labels.push([loc.lon, loc.lat, name, p.class])
          } else ways.push({ nodes, geometry: nodes.map((id) => points.get(id)), tags: { highway } })
        }
      }
    }
  }
  for (const way of ways) {
    const matches = way.nodes.map((id) => names.get(id)).filter(Boolean)
    if (matches.length > 1 && matches.every((n) => n === matches[0])) way.tags.name = matches[0]
  }
  const graph = streetGraph(ways, bbox)
  if (graph.nodes.length < 25) throw Error('No connected streets for this place.')
  return { ...graph, approximate: true, background: { bbox, labels, water, parks } }
}

export async function fallbackGraph(center, signal) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(11500)])
  if (!release || Date.now() > until) {
    const r = await fetch(provider, { signal: deadline })
    if (!r.ok) throw Error('Map metadata unavailable')
    const url = (await r.json()).tiles[0]
    const version = url.match(
      /^https:\/\/tiles\.openfreemap\.org\/planet\/([a-zA-Z0-9_-]+)\/\{z\}\/\{x\}\/\{y\}\.pbf$/,
    )
    if (!version) throw Error('Unknown map release')
    release = version[1]
    until = Date.now() + 3600000
  }
  const area = layout(center)
  const records = await Promise.allSettled(
    area.coords.map(async ([x, y]) => {
      const r = await fetch(provider + '/' + release + '/' + area.z + '/' + x + '/' + y + '.pbf', {
        signal: deadline,
      })
      if (!r.ok) throw Error('Map tile unavailable')
      const bytes = new Uint8Array(await r.arrayBuffer())
      // Most responses are decoded by fetch. Some tile hosts serve raw gzip.
      const data =
        bytes[0] === 0x1f && bytes[1] === 0x8b
          ? gunzipSync(bytes, { maxOutputLength: 16 * 1024 * 1024 })
          : bytes
      return { x, y, tile: new VectorTile(new Pbf(data)) }
    }),
  )
  signal.throwIfAborted()
  const valid = records.filter((r) => r.status === 'fulfilled').map((r) => r.value)
  if (!valid.length) throw Error('Map tiles unavailable')
  return extractTiles(area, valid)
}
