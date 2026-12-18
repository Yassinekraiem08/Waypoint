import { useLayoutEffect, useMemo, useRef, useState, useEffect } from 'react'
import { Plus, Minus, Scan, Layers, MapPin, Construction, Navigation } from 'lucide-react'
import { baseMap, fit, viewport, pathDrawing } from './cartography.js'
import { nearest, segment, km, algorithms, colors } from './catalog.js'

function nearestSegment(data, model, [x, y], zoom) {
  let id = -1,
    best = 22 / zoom
  data.edges.forEach(([a, b], i) => {
    const [u, v] = model.xy[a],
      [ex, ey] = model.xy[b],
      dx = ex - u,
      dy = ey - v
    if (
      Math.min(u, ex) > x + best ||
      Math.max(u, ex) < x - best ||
      Math.min(v, ey) > y + best ||
      Math.max(v, ey) < y - best
    )
      return
    const t = Math.max(0, Math.min(1, ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy || 1)))
    const d = Math.hypot(x - u - t * dx, y - v - t * dy)
    if (d < best) {
      best = d
      id = i
    }
  })
  return id === -1 ? null : segment(data, id)
}
function midPoint(path, xy) {
  const list = path.map((id) => xy[id])
  let length = 0
  const portions = list.map(([x, y], i) =>
    i ? (length += Math.hypot(x - list[i - 1][0], y - list[i - 1][1])) : 0,
  )
  const j = portions.findIndex((d) => d >= length * 0.43)
  if (j <= 0) return list[0]
  const t = (length * 0.43 - portions[j - 1]) / (portions[j] - portions[j - 1])
  return list[j].map((c, k) => list[j - 1][k] + t * (c - list[j - 1][k]))
}
function useSize(el) {
  const [size, update] = useState({ w: 1, h: 1 })
  useLayoutEffect(() => {
    const measure = () => update({ w: el.current.clientWidth, h: el.current.clientHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(el.current)
    measure()
    return () => observer.disconnect()
  }, [el])
  return size
}
function Pane({
  model,
  data,
  result,
  city,
  progress,
  dark,
  camera,
  update,
  anchor,
  points,
  closed,
  ghost,
  i,
  many,
  tool,
  choose,
  network,
  hideSearch,
  notice,
  compact,
  sharedFit,
}) {
  const base = useRef(),
    trace = useRef(),
    holder = useRef(),
    gestures = useRef(new Map()),
    gesture = useRef()
  const { w, h } = useSize(holder)
  const [marker, setMarker] = useState(null)
  const ox = many || compact ? 0 : Math.min(386, w * 0.44),
    oy = compact ? (many ? -22 : -8) : many ? 0 : -10
  const view = useMemo(() => {
    const fitted = fit(sharedFit, w, h, ox, oy, many)
    if (compact && many) fitted.k *= 0.9
    const cam = camera || fitted
    return viewport(cam, w, h, ox, oy)
  }, [camera, sharedFit, w, h, ox, oy, many])
  const [a, b] = points
  const start = model.xy[a.id],
    goal = model.xy[b.id]
  const { toWorld, toScreen, k } = view
  const color = colors[i]
  useLayoutEffect(() => {
    baseMap(base.current, model, view, dark, city, network || tool === 'block', [start, goal])
  }, [model, view, dark, city, network, tool, start, goal])
  useLayoutEffect(() => {
    pathDrawing(trace.current, model, view, result, progress, color, closed, ghost, hideSearch, dark)
  }, [model, view, result, progress, color, closed, ghost, hideSearch, dark])
  function zoom(factor, at = [(w + ox) / 2, (h + oy) / 2]) {
    const [x, y] = toWorld(at)
    const nextK = Math.max(Math.min(0.085, w / 14500), Math.min(3.5, k * factor))
    update({ x: x + ((w + ox) / 2 - at[0]) / nextK, y: y + ((h + oy) / 2 - at[1]) / nextK, k: nextK })
  }
  useEffect(() => {
    const el = holder.current
    function scroll(e) {
      e.preventDefault()
      zoom(Math.exp(-Math.sign(e.deltaY) * Math.min(0.35, Math.abs(e.deltaY) * 0.002)), local(e))
    }
    el.addEventListener('wheel', scroll, { passive: false })
    return () => el.removeEventListener('wheel', scroll)
  })
  const local = (e) => {
    const r = holder.current.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  function begin(e) {
    if (e.button !== 0) return
    const m = gestures.current
    holder.current.setPointerCapture(e.pointerId)
    m.set(e.pointerId, local(e))
    const id = tool === 'block' ? null : e.target.closest('[data-pin]')?.dataset.pin
    if (m.size === 1)
      gesture.current = {
        pos: local(e),
        center: toWorld([(w + ox) / 2, (h + oy) / 2]),
        id,
        moved: false,
      }
    if (m.size === 2) {
      gesture.current = { pinch: true, dist: pinch().dist }
      setMarker(null)
    }
  }
  function pinch() {
    const [[x, y], [u, v]] = [...gestures.current.values()]
    return { at: [(x + u) / 2, (y + v) / 2], dist: Math.max(1, Math.hypot(x - u, y - v)) }
  }
  function move(e) {
    const m = gestures.current
    if (!m.has(e.pointerId)) return
    const p = local(e)
    m.set(e.pointerId, p)
    const g = gesture.current
    if (g.pinch) {
      if (m.size !== 2) return
      const { dist, at } = pinch()
      zoom(dist / g.dist, at)
      g.dist = dist
      return
    }
    const dx = p[0] - g.pos[0],
      dy = p[1] - g.pos[1]
    if (!g.moved && Math.hypot(dx, dy) < 4) return
    g.moved = true
    if (g.id) {
      setMarker({ pin: g.id, pos: p })
      return
    }
    update({ x: g.center[0] - dx / k, y: g.center[1] - dy / k, k })
  }
  function finish(e, cancelled = false) {
    if (!gestures.current.delete(e.pointerId)) return
    const g = gesture.current
    setMarker(null)
    if (cancelled || g.pinch || (!g.id && g.moved)) return
    const use = g.id || tool
    const p = toWorld(local(e))
    if (use === 'block') {
      const s = nearestSegment(data, model, p, k)
      return s ? choose('block', s) : notice('Tap closer to a highlighted street.')
    }
    if (g.id && !g.moved) return choose(g.id, null)
    const point = nearest(data, model.inverse(p))
    if (point.meters > Math.max(130, 29 / k)) return notice('Choose a street inside the loaded network.')
    choose(use, point)
  }
  function pos(v) {
    return { left: v[0], top: v[1] }
  }
  const pin = (id, coords) => pos(marker?.pin === id ? marker.pos : toScreen(coords))
  const at =
    result?.path.length > 1 && !many && progress < 0 ? toScreen(midPoint(result.path, model.xy)) : null
  const scale = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((v) => k * v > 46) || 5000
  return (
    <div
      className={'pane ' + (tool ? 'selecting' : '')}
      ref={holder}
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={(e) => finish(e)}
      onPointerCancel={(e) => finish(e, true)}
      role="region"
      tabIndex={0}
      aria-label={(result ? algorithms[result.id][0] + ' · ' : '') + 'Route map'}
      onKeyDown={(e) => {
        const pan = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
          e.key
        ]
        if (pan) {
          e.preventDefault()
          const [x, y] = toWorld([(w + ox) / 2, (h + oy) / 2])
          update({ x: x + (pan[0] * 65) / k, y: y + (pan[1] * 65) / k, k })
        }
        if (e.key === '+' || e.key === '=') zoom(1.4)
        if (e.key === '-') zoom(1 / 1.4)
      }}
    >
      <canvas ref={base} aria-hidden="true" />
      <canvas ref={trace} aria-hidden="true" />
      {closed.length > 0 &&
        anchor.map(([u, v]) => (
          <span
            className="barricade"
            key={u + '-' + v}
            style={pos(
              toScreen([(model.xy[u][0] + model.xy[v][0]) / 2, (model.xy[u][1] + model.xy[v][1]) / 2]),
            )}
          >
            <Construction size={17} />
          </span>
        ))}
      {at && (
        <span className="distance-badge" style={pos(at)}>
          <Navigation size={13} fill="currentColor" />
          {km(result.distance)}
        </span>
      )}
      <button
        aria-label="Move start"
        data-pin="start"
        className="startPin"
        style={pin('start', start)}
        onClick={(e) => {
          if (e.detail === 0) choose('start', null)
        }}
      >
        <span />
      </button>
      <button
        aria-label="Move destination"
        data-pin="end"
        className="endPin"
        style={pin('end', goal)}
        onClick={(e) => {
          if (e.detail === 0) choose('end', null)
        }}
      >
        <MapPin size={many ? 31 : 42} strokeWidth={1.4} fill="currentColor" />
        <i />
      </button>
      {many && result && (
        <div className="pane-title" style={{ '--tone': color }}>
          <i />
          {algorithms[result.id][0]}
          <small>{km(result.distance)}</small>
        </div>
      )}
      {!i && (
        <div className="scale" style={{ width: scale * k }}>
          {km(scale).replace('.00', '')}
        </div>
      )}
    </div>
  )
}
export default function MapView(props) {
  const { model, data, rows, points, closed, compact, network, setNetwork, progress, fitId, notice } =
    props
  const [camera, setCamera] = useState(null)
  const many = rows.length > 1
  const sharedFit = useMemo(() => {
    const pts = points.map((pt) => model.xy[pt.id])
    for (const row of rows) for (const id of row.path) pts.push(model.xy[id])
    return pts
  }, [model, points, rows])
  const closedLines = useMemo(
    () => closed.flatMap((c) => c.ids.map((id) => data.edges[id])),
    [closed, data],
  )
  const anchor = useMemo(
    () =>
      closed.map((c) => {
        if (c.ids.length === 1) return data.edges[c.ids[0]]
        const coords = c.ids.map((idx) => model.xy[data.edges[idx][0]])
        const mid = coords.reduce(
          ([x, y], [a, b]) => [x + a / coords.length, y + b / coords.length],
          [0, 0],
        )
        const dist = ([x, y]) => Math.hypot(x - mid[0], y - mid[1])
        return data.edges[
          c.ids[coords.reduce((best, p, i) => (dist(p) < dist(coords[best]) ? i : best), 0)]
        ]
      }),
    [closed, data, model],
  )
  const host = useRef()
  const { w, h } = useSize(host)
  useLayoutEffect(() => {
    setCamera(null)
  }, [fitId, w, h, many])
  const limit = (cam) => {
    const [l, t, r, b] = model.limits
    setCamera({ ...cam, x: Math.max(l, Math.min(r, cam.x)), y: Math.max(t, Math.min(b, cam.y)) })
  }
  function zoom(f) {
    const first = host.current.firstElementChild
    const cam =
      camera ||
      fit(
        sharedFit,
        first.clientWidth,
        first.clientHeight,
        many || compact ? 0 : Math.min(386, w * 0.44),
        compact ? (many ? -22 : -8) : many ? 0 : -10,
        many,
      )
    limit({ ...cam, k: Math.min(3.5, Math.max(Math.min(0.085, first.clientWidth / 14500), cam.k * f)) })
  }
  const max = Math.max(...rows.map((r) => r.expanded), 1)
  return (
    <>
      <div className={'maps n' + Math.max(1, rows.length)} ref={host}>
        {(rows.length ? rows : [null]).map((result, i) => (
          <Pane
            {...props}
            key={i}
            update={limit}
            camera={camera}
            i={i}
            sharedFit={sharedFit}
            result={result}
            many={many}
            progress={
              progress < 0 ? -1 : Math.min(1, (progress * max) / Math.max(1, result?.expanded || 1))
            }
            closed={closedLines}
            anchor={anchor}
          />
        ))}
      </div>
      <div className="mapButtons stack">
        <button
          title="Street network"
          aria-label="Street network"
          aria-pressed={network}
          onClick={() => {
            setNetwork(!network)
            notice(network ? 'Street overlay hidden' : 'Showing routable streets')
          }}
        >
          <Layers size={20} />
        </button>
        <div className="stack">
          <button onClick={() => zoom(1.42)} aria-label="Zoom in" title="Zoom in">
            <Plus />
          </button>
          <button onClick={() => zoom(1 / 1.42)} aria-label="Zoom out" title="Zoom out">
            <Minus />
          </button>
        </div>
        <button onClick={() => setCamera(null)} title="Fit route" aria-label="Fit route">
          <Scan size={20} />
        </button>
      </div>
    </>
  )
}
