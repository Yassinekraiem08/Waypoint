// Same-origin requests let the six bundled maps stay independent from the
// availability and cross-origin policies of live data providers.
const cache = new Map()
async function request(params, signal, ms) {
  const url = '/api/map?' + new URLSearchParams(params)
  if (cache.has(url)) return cache.get(url)
  const deadline = AbortSignal.timeout(ms)
  try {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, deadline]),
      credentials: 'omit',
    })
    const payload = await response.json()
    if (!response.ok) throw new Error(payload.error || 'Live data unavailable. Try an included city.')
    if (cache.size >= 10) cache.delete(cache.keys().next().value)
    cache.set(url, payload)
    return payload
  } catch (e) {
    signal.throwIfAborted()
    if (deadline.aborted || e instanceof TypeError || e instanceof SyntaxError)
      throw new Error('Could not load live data. Try an included city or check your connection.')
    throw e
  }
}
export const findArea = (q, signal) => request({ q: q.trim() }, signal, 12000)
export const loadArea = ([lon, lat], signal) => request({ lon, lat }, signal, 27000)
