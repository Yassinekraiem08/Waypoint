import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import handler from '../api/map.js'
import { layout, extractTiles } from '../src/tileGraph.js'
async function call(url, method = 'GET') {
  const res = new EventEmitter()
  res.headers = {}
  res.setHeader = (k, v) => {
    res.headers[k] = v
  }
  res.end = (text) => {
    res.data = JSON.parse(text)
  }
  await handler({ url, method }, res)
  return res
}
test('only accepts GET with a place or a bounded center', async () => {
  assert.equal((await call('/api/map?q=hello', 'POST')).statusCode, 405)
  for (const q of [
    '',
    '?q=',
    '?q=' + 'a'.repeat(101),
    '?lon=3&lat=88',
    '?lon=-225&lat=20',
    '?lon=0&lat=abc',
    '?lon=10',
  ]) {
    assert.equal((await call('/api/map' + q)).statusCode, 400)
  }
})
test('keeps place lookup on the configured provider', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(new URL(url).hostname, 'photon.komoot.io')
    return Response.json({
      features: [{ properties: { name: 'Boston' }, geometry: { coordinates: [-71, 42] } }],
    })
  })
  const res = await call('/api/map?q=Boston')
  assert.deepEqual(res.data, [{ name: 'Boston', center: [-71, 42] }])
  assert.match(res.headers['Cache-Control'], /private/)
})
test('bounded street request returns a graph ready to display', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).hostname, 'overpass.private.coffee')
    assert.equal(options.method, 'POST')
    return Response.json({
      elements: [
        {
          nodes: [1, 2],
          geometry: [
            { lat: 42, lon: -71 },
            { lat: 42.001, lon: -71 },
          ],
          tags: { highway: 'residential', name: 'Main' },
        },
      ],
    })
  })
  const res = await call('/api/map?lon=-71&lat=42')
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.data.edges, [[0, 1]])
  assert.deepEqual(res.data.names, ['Main'])
})

test('tile fallback uses only road vertices in the selected window', () => {
  const center = [-71.05977, 42.35843],
    area = layout(center)
  const size = 2 ** area.z,
    u = (center[0] / 360 + 0.5) * size,
    v = (size * (1 - Math.asinh(Math.tan((center[1] * Math.PI) / 180)) / Math.PI)) / 2
  const x = Math.floor(u),
    y = Math.floor(v)
  assert.equal(area.coords.length, 4)
  assert.ok(area.coords.some(([a, b]) => a === x && b === y))
  const make = (offset) =>
    Array.from({ length: 30 }, (_, i) => ({ x: (u - x) * 4096 + i, y: (v - y) * 4096 + offset }))
  const tile = {
    layers: {
      transportation: {
        length: 2,
        feature(i) {
          return {
            properties: { class: i ? 'rail' : 'minor' },
            extent: 4096,
            type: 2,
            loadGeometry: () => [make(i)],
          }
        },
      },
    },
  }
  const graph = extractTiles(area, [{ x, y, tile }])
  assert.equal(graph.approximate, true)
  assert.equal(graph.nodes.length, 30)
  assert.equal(graph.edges.length, 29)
})
