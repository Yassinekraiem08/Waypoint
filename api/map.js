// Only two fixed operations are exposed. A caller can't supply an upstream
// hostname, a query language expression or the size of a street extract.
import { fallbackGraph } from '../src/tileGraph.js'
import { findArea, loadArea } from '../src/live.js'
let running = 0
export default async function handler(req, res) {
  const reply = (code, obj) => {
    res.statusCode = code
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    if (code !== 200) res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify(obj))
  }
  if (req.method !== 'GET') return reply(405, { error: 'Use GET.' })
  const params = new URL(req.url, 'https://waypoint.local').searchParams
  const q = params.get('q')?.trim()
  const coord = ['lon', 'lat'].map((k) => params.get(k))
  const invalid =
    coord.some((v) => !v?.trim() || !Number.isFinite(Number(v))) ||
    Math.abs(Number(coord[0])) > 180 ||
    Math.abs(Number(coord[1])) > 85
  if (params.has('q') ? !q || q.length > 100 : invalid)
    return reply(400, { error: 'Choose a valid location.' })
  if (running >= 3) return reply(429, { error: 'Live maps are busy. Try an included city.' })
  const controller = new AbortController()
  const cancel = () => controller.abort()
  res.once('close', cancel)
  running++
  try {
    const result = q
      ? await findArea(q, controller.signal)
      : await loadArea(coord.map(Number), controller.signal).catch((err) => {
          if (controller.signal.aborted || err.message.startsWith('No connected')) throw err
          return fallbackGraph(coord.map(Number), controller.signal)
        })
    if (!q && (result.nodes.length > 52000 || Buffer.byteLength(JSON.stringify(result)) > 4000000))
      return reply(422, { error: 'Too many streets. Choose another area.' })
    if (!q) res.setHeader('Cache-Control', 'public, max-age=900, s-maxage=86400')
    else res.setHeader('Cache-Control', 'private, max-age=300')
    reply(200, result)
  } catch (err) {
    if (res.destroyed) return
    const msg = err.message
    if (msg.startsWith('No connected')) return reply(422, { error: msg })
    if (/busy|wait a second/.test(msg)) return reply(429, { error: msg })
    return reply(503, {
      error: q
        ? 'Place search unavailable. Try an included city.'
        : 'Street service temporarily unavailable. Try an included city.',
    })
  } finally {
    running--
    res.off('close', cancel)
  }
}
