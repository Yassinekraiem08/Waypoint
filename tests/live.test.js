import test from 'node:test'
import assert from 'node:assert/strict'
import { findArea, loadArea } from '../src/live.js'
import { buildGraph } from '../src/engine/graph.js'

// No live calls in CI. Small extracts exercise the shape returned by out geom.
const center = [1, 52]
function way(ids, tags = {}, geometry = ids.map(id => ({ lon: 1 + id / 10000, lat: 52 }))) {
  return { type: 'way', nodes: ids, geometry, tags: { highway: 'residential', ...tags } }
}

function reply(t, value, status = 200) {
  return t.mock.method(globalThis, 'fetch', async () => Response.json(value, { status }))
}

test('search is explicit, encoded, rate-limited, and cached within the session', async t => {
  const request = reply(t, { features: [
    { properties: { name: 'Hull', city: 'Hull', country: 'United Kingdom' }, geometry: { coordinates: center } },
    { properties: { name: 'Missing' } },
    { properties: { name: 'Invalid' }, geometry: { coordinates: [0, 90] } },
  ] })
  const expected = [{ name: 'Hull, United Kingdom', center }]
  assert.deepEqual(await findArea('   '), [])
  assert.deepEqual(await findArea('  Hull & UK   '), expected)
  assert.deepEqual(await findArea('hull  &  uk'), expected)
  await assert.rejects(findArea('Elsewhere'), /wait a second/)
  assert.equal(request.mock.callCount(), 1)
  const [url, init] = request.mock.calls[0].arguments
  assert.equal(new URL(url).searchParams.get('q'), 'Hull & UK')
  assert.equal(init.method, 'GET')
})

test('one bounded query yields a dense, undirected, named graph of the largest component', async t => {
  const request = reply(t, { elements: [
    way([8, 9], { name: 'Island' }),
    way([1, 2, 2, 3], { name: 'Pont', 'name:en': 'Bridge', oneway: 'yes' }),
    way([3, 2]),
    way([3, 4]),
    way([4, 5], { highway: 'primary_link', name: 'Bridge' }),
    way([5, 6], { access: 'private' }),
    way([5, 7], { highway: 'footway' }),
    way([5, 8], { area: 'yes' }),
  ] })
  const graph = await loadArea(center)
  assert.equal(graph.nodes.length, 5)
  assert.deepEqual(graph.names, ['Bridge'])
  assert.deepEqual(graph.labels, [0, 0, -1, 0])
  assert.deepEqual(graph.edges, [[0, 1], [1, 2], [2, 3], [3, 4]])
  assert.equal(buildGraph(graph).adj[2].length, 2)
  assert.equal(await loadArea(center), graph)
  assert.equal(request.mock.callCount(), 1)
  const [, init] = request.mock.calls[0].arguments
  const [w, s, e, n] = graph.bbox
  assert.ok(w < 1 && e > 1 && s < 52 && n > 52)
  assert.equal(init.method, 'POST')
  assert.ok(init.body.get('data').includes('(' + [s, w, n, e].join(',') + ')'))
})

test('clipping never joins nodes across an out-of-bounds gap', async t => {
  reply(t, { elements: [
    way([1, 2, 3, 4, 5, 6], {}, [0, 1, 2, 500, 4, 5].map(x => ({ lon: 3 + x / 1000, lat: 52 }))),
  ] })
  const graph = await loadArea([3, 52])
  assert.equal(graph.nodes.length, 3)
  assert.equal(graph.edges.length, 2)
})

test('rejects malformed centers before sending', async t => {
  const request = reply(t, {})
  for (const point of [null, [0, 90], [200, 0], ['0', 0], [NaN, 0]]) {
    await assert.rejects(loadArea(point), /within the map/)
  }
  assert.equal(request.mock.callCount(), 0)
})

for (const [title, status, body, message] of [
  ['quota', 429, {}, /busy/],
  ['service failure', 503, {}, /unavailable/],
  ['malformed payload', 200, {}, /unavailable/],
  ['partial result', 200, { remark: 'timeout', elements: [way([1, 2])] }, /unavailable/],
  ['empty roads', 200, { elements: [] }, /No connected streets/],
  ['isolated nodes', 200, { elements: [way([1, 1])] }, /No connected streets/],
]) {
  test('handles ' + title, async t => {
    reply(t, body, status)
    await assert.rejects(loadArea([1.001, 52]), message)
  })
}

test('timeout cancels the request and offers the preset fallback', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason))
  }))
  const pending = loadArea([1.002, 52])
  t.mock.timers.tick(23000)
  await assert.rejects(pending, /timed out/)
})

test('cancellation preserves the abort reason and skips already-cancelled lookups', async t => {
  const request = t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason))
  }))
  const controller = new AbortController()
  const pending = loadArea([1.003, 52], controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  await assert.rejects(findArea('London', controller.signal), { name: 'AbortError' })
  assert.equal(request.mock.callCount(), 1)
})
