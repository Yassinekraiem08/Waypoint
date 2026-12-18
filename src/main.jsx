import { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Sun,
  Moon,
  ChartNoAxesColumn,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  MapPin,
  RotateCcw,
  CircleHelp,
  Construction,
  Plus,
  X,
  Split,
  Route,
  Eye,
  EyeOff,
  StepForward,
  RefreshCw,
  MapPinned,
  ArrowRight,
  ChevronsUpDown,
  Undo2,
  Activity,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import './style.css'
import {
  algorithms,
  colors,
  cities,
  nearest,
  readData,
  prepare,
  preset,
  closedEdges,
  detour,
  count,
  km,
  ms,
} from './catalog.js'
import { projectCity } from './cartography.js'
import MapView from './Map.jsx'
import { Benchmarks, Help, CityDialog, PointDialog, Dialog } from './Dialogs.jsx'

function useCompact() {
  const q = '(max-width: 760px)'
  const [v, set] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q),
      fn = () => set(m.matches)
    m.addEventListener('change', fn)
    return () => m.removeEventListener('change', fn)
  }, [])
  return v
}
const empty = []
function useSearch(data, points, algos, closed, weight, reset) {
  const input = useMemo(
    () => ({
      a: points[0].id,
      b: points[1].id,
      algos,
      weight,
      reset,
      blocked: closedEdges(data, closed),
    }),
    [points, algos, closed, weight, reset, data],
  )
  const active = useRef(null)
  const worker = useRef(),
    requests = useRef(0)
  const [report, set] = useState(null)
  const [error, fail] = useState('')
  useEffect(() => {
    const service = new Worker(new URL('./search.worker.js', import.meta.url), { type: 'module' })
    worker.current = service
    service.onmessage = ({ data: message }) => {
      if (message.serial !== undefined && message.serial !== requests.current) return
      if (message.error) fail(message.error)
      else set({ ...message, input: active.current })
    }
    service.onerror = () => fail('Search worker stopped. Reload to try again.')
    service.postMessage({ init: { nodes: data.nodes, edges: data.edges } })
    return () => service.terminate()
  }, [data])
  useEffect(() => {
    const serial = ++requests.current
    fail('')
    active.current = input
    worker.current.postMessage({ serial, ...input })
  }, [input])
  const pending = report?.input !== input
  return {
    rows: pending ? empty : report.results,
    shortest: pending ? Infinity : report.shortest,
    error,
    pending,
  }
}
function usePlayback(rows) {
  const [progress, seek] = useState(-1),
    [playing, play] = useState(false),
    [speed, rate] = useState(1)
  const max = Math.max(1, ...rows.map((r) => r.expanded))
  const current = useRef(progress)
  current.current = progress
  const auto = useRef(false)
  const start = useCallback(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      seek(1)
      play(false)
    } else {
      seek(0)
      play(true)
    }
  }, [])
  useEffect(() => {
    if (auto.current && rows.length) {
      start()
      auto.current = false
    } else {
      seek(-1)
      play(false)
    }
  }, [rows, start])
  useEffect(() => {
    if (!playing) return
    const length = Math.max(2500, Math.min(8500, Math.sqrt(max) * 93))
    let frame,
      then = performance.now(),
      p = Math.max(current.current, 0)
    const step = (now) => {
      p = Math.min(1, p + ((now - then) * speed) / length)
      then = now
      seek(p)
      if (p === 1) play(false)
      else frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing, speed, max])
  function toggle() {
    if (progress < 0 || progress === 1) start()
    else play(!playing)
  }
  return {
    progress,
    playing,
    speed,
    rate,
    max,
    toggle,
    auto,
    start,
    go: (p) => {
      play(false)
      seek(p)
    },
    stop: () => {
      seek(-1)
      play(false)
    },
  }
}
function Playback({ pb, hide, setHide }) {
  const { progress, playing, max, go, speed, rate, toggle } = pb
  const value = Math.round(max * progress)
  return (
    <div className="playback panel">
      <button
        aria-label={playing ? 'Pause' : progress === 1 ? 'Replay' : 'Resume'}
        className="roundPlay"
        onClick={toggle}
      >
        {playing ? (
          <Pause size={16} fill="currentColor" />
        ) : progress === 1 ? (
          <RotateCcw size={17} />
        ) : (
          <Play size={15} fill="currentColor" />
        )}
      </button>
      <button
        aria-label="Next expansion"
        title="Next expansion"
        disabled={value >= max}
        onClick={() => go((value + 1) / max)}
      >
        <StepForward size={18} />
      </button>
      <input
        type="range"
        aria-label="Search progress"
        min={0}
        max={max}
        value={value}
        onChange={(e) => go(Number(e.target.value) / max)}
      />
      <button
        className="speed"
        title="Playback speed"
        aria-label={'Playback speed ' + speed + '×'}
        onClick={() => rate(speed === 4 ? 0.5 : speed * 2)}
      >
        {speed}×
      </button>
      <button
        className="hideTrace"
        title="Toggle explored streets"
        aria-label="Toggle explored streets"
        aria-pressed={!hide}
        onClick={() => setHide(!hide)}
      >
        {hide ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
      <button title="Exit playback" aria-label="Exit playback" onClick={pb.stop}>
        <X size={18} />
      </button>
    </div>
  )
}
function Stats({ rows, progress, max, shortest, ghost, open }) {
  const timing = progress < 0 ? 'Preview' : progress < 1 ? 'Exploring' : 'Complete'
  return (
    <section className="stats">
      <button className="statHeader" onClick={open}>
        <span>
          <Activity size={15} />
          {timing}
        </span>
        <span>
          Details <ArrowRight size={13} />
        </span>
      </button>
      {rows.map((r, i) => (
        <div key={r.id}>
          {rows.length > 1 && (
            <strong className="statName" style={{ '--tone': colors[i] }}>
              <i />
              {algorithms[r.id][0]}
              {r.repair ? ' · repair' : ''}
            </strong>
          )}
          <div className="figures">
            <span>
              {km(r.distance)}
              <small>Distance</small>
            </span>
            <span>
              {count(progress < 0 ? r.expanded : Math.min(r.expanded, Math.round(progress * max)))}
              <small>Expanded</small>
            </span>
            <span>
              {ms(r.elapsed)}
              <small>Search time</small>
            </span>
          </div>
        </div>
      ))}
      {ghost && Number.isFinite(shortest) && Number.isFinite(ghost.shortest) && (
        <p className="detour">
          Shortest route {km(ghost.shortest)} → {km(shortest)} ({shortest >= ghost.shortest ? '+' : '−'}
          {km(Math.abs(shortest - ghost.shortest))})
        </p>
      )}
    </section>
  )
}
function Breakdown({ rows, data, shortest, close }) {
  return (
    <Dialog title="Search details" close={close}>
      <p>
        {count(data.nodes.length)} nodes · {count(data.edges.length)} edges
      </p>
      {rows.map((r) => (
        <section className="breakdown" key={r.id}>
          <h4>
            {algorithms[r.id][0]}
            {r.repair ? ' · repair' : ''}
          </h4>
          <p>{algorithms[r.id][1]}</p>
          <dl>
            {Object.entries({
              'Route length': km(r.distance),
              'Extra distance': !Number.isFinite(shortest)
                ? '—'
                : km(Math.max(0, r.distance - shortest)),
              'Search time': ms(r.elapsed),
              Expansions: count(r.expanded),
              'Peak frontier': count(r.frontier),
              'Network explored': ((100 * new Set(r.visited).size) / data.nodes.length).toFixed(1) + '%',
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p className="footnote">
        Elapsed time covers a single search with tracing in a browser worker. Replay uses the same
        measurements. Equal playback steps represent equal expansion counts. Network explored counts
        distinct nodes. D* Lite repair reuses the previous plan.
      </p>
    </Dialog>
  )
}
function Studio({ entry, switchCity, dark, toggleTheme, initialDialog }) {
  const { city, data, model, initial, cityName } = entry
  const compact = useCompact()
  const [points, setPoints] = useState(initial),
    [algos, setAlgos] = useState(['astar']),
    [closed, setClosed] = useState([]),
    [ghost, setGhost] = useState(null)
  const [weight, setWeight] = useState(1.5),
    [network, setNetwork] = useState(false),
    [hide, setHide] = useState(false)
  const [tool, setTool] = useState(''),
    [modal, show] = useState(initialDialog || ''),
    [collapsed, collapse] = useState(false)
  const [home, resetView] = useState(0)
  const [snack, notify] = useState('')
  const msgTimer = useRef()
  function notice(m) {
    clearTimeout(msgTimer.current)
    notify(m)
    msgTimer.current = setTimeout(() => notify(''), 3300)
  }
  const { rows, shortest, error, pending } = useSearch(data, points, algos, closed, weight, home)
  const pb = usePlayback(rows)
  const many = algos.length > 1
  const sample = useMemo(() => detour(data, rows[0]?.path, city), [rows, data, city])
  const fitId =
    home +
    '/' +
    points.map((p) => p.id).join('-') +
    '/' +
    algos.join(',') +
    '/' +
    closed.length +
    '/' +
    weight
  function reset() {
    resetView((h) => h + 1)
    notify('')
    pb.rate(1)
    pb.auto.current = false
    setPoints(initial)
    setClosed([])
    setGhost(null)
    setTool('')
    setNetwork(false)
    setHide(false)
    setAlgos(['astar'])
    setWeight(1.5)
    pb.stop()
    collapse(false)
    show('')
  }
  function alter(list, experiment = false) {
    if (!closed.length && list.length) setGhost({ path: rows[0]?.path, shortest })
    if (!list.length) setGhost(null)
    pb.auto.current = true
    setClosed(list)
    setTool('')
    setHide(false)
    if (experiment) setAlgos(['astar', 'dstar'])
    if (compact) collapse(true)
  }
  function choose(which, pt) {
    show('')
    notify('')
    if (which === 'block') {
      const exists = closed.find((c) => c.ids.includes(pt.ids[0]))
      return alter(exists ? closed.filter((c) => c !== exists) : [...closed, pt])
    }
    if (!pt) {
      setTool(which)
      if (compact) collapse(true)
      return
    }
    const idx = which === 'end' ? 1 : 0
    if (pt.id === points[1 - idx].id) {
      notice('Choose two different points.')
      return
    }
    setPoints(points.map((p, i) => (i === idx ? pt : p)))
    setGhost(null)
    setTool(which ? '' : 'end')
    if (!which && compact) collapse(true)
  }
  function pickAlg(set, run = false) {
    pb.stop()
    pb.auto.current = run
    setAlgos(set)
    setTool('')
    setHide(false)
    if (run && compact) collapse(true)
  }
  function close() {
    show('')
    if (location.hash === '#benchmarks')
      history.replaceState(null, '', location.pathname + location.search)
  }
  useEffect(() => {
    function keys(e) {
      if (modal || ['INPUT', 'SELECT', 'A'].includes(e.target.tagName)) return
      if (e.key === 'Escape') {
        setTool('')
        pb.stop()
      }
      if (e.code === 'Space' && e.target.tagName !== 'BUTTON' && rows.length) {
        e.preventDefault()
        pb.toggle()
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  const mapProps = {
    data,
    model,
    points,
    city,
    rows,
    dark,
    progress: pb.progress,
    network,
    setNetwork,
    hideSearch: hide,
    closed,
    ghost: ghost?.path,
    choose,
    tool,
    fitId,
    notice,
    compact,
  }
  const labels = {
    start: 'Choose a starting point',
    end: 'Choose a destination',
    block: 'Tap a road segment to close or reopen it',
  }
  const short = compact && collapsed

  return (
    <div
      className={
        'studio' +
        (many ? ' comparing' : '') +
        (short ? ' minimized' : '') +
        (pb.progress >= 0 ? ' hasPlayer' : '')
      }
    >
      <MapView {...mapProps} />
      <div className="toolbar">
        <button className="panel city" onClick={() => show('city')}>
          <MapPinned size={18} />
          <span>
            {cityName}
            {data.approximate && <small>Approximate roads</small>}
          </span>
          <ChevronDown size={15} />
        </button>
        <button
          className="panel bench"
          title="Benchmarks"
          aria-label="Benchmarks"
          onClick={() => show('bench')}
        >
          <ChartNoAxesColumn size={18} />
          <span>Benchmarks</span>
        </button>
        <button
          className="panel theme"
          aria-label={dark ? 'Light mode' : 'Dark mode'}
          onClick={toggleTheme}
        >
          {dark ? <Sun size={20} /> : <Moon size={18} />}
        </button>
      </div>
      <aside className="panel sidebar">
        <header className="brand">
          <button
            className="brandName"
            onClick={() => (compact ? collapse(!collapsed) : show('help'))}
            aria-label={compact ? (collapsed ? 'Expand panel' : 'Collapse panel') : 'About Waypoint'}
          >
            <img src="/mark.svg" width="35" height="35" alt="" />
            <h1>Waypoint</h1>
            {compact && !collapsed && <ChevronDown size={18} />}
          </button>
          {short && (
            <button className="summary" onClick={() => collapse(false)}>
              {many ? algos.length + ' searches' : algorithms[algos[0]][0]} · {km(rows[0]?.distance)}
              <ChevronUp size={16} />
            </button>
          )}
          {!short && (
            <div>
              <button
                className="iconBtn"
                title="Reset example"
                aria-label="Reset example"
                onClick={reset}
              >
                <RotateCcw size={18} />
              </button>
              <button
                className="iconBtn"
                title="How to use Waypoint"
                aria-label="How to use Waypoint"
                onClick={() => show('help')}
              >
                <CircleHelp size={20} />
              </button>
            </div>
          )}
        </header>
        {!short && (
          <div className="contents">
            {data.approximate && (
              <p className="footnote">
                Street data unavailable. Showing a simplified map using shared tile vertices. Some
                intersections may be missing or misconnected.
              </p>
            )}
            <div className="segments">
              <button aria-pressed={!many} onClick={() => many && pickAlg([algos[0]])}>
                <Route size={16} />
                Explore
              </button>
              <button
                aria-pressed={many}
                onClick={() =>
                  !many && pickAlg([algos[0], algos[0] === 'dijkstra' ? 'astar' : 'dijkstra'], true)
                }
              >
                <Split size={16} />
                Compare
              </button>
            </div>
            <div className="stops">
              <div className="symbols">
                <i />
                <b />
                <MapPin size={16} strokeWidth={2.4} />
              </div>
              <div className="inputs">
                {points.map((p, i) => (
                  <button
                    key={i}
                    aria-label={(i ? 'Destination, ' : 'Starting point, ') + p.name}
                    onClick={() => show(i ? 'end' : 'start')}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              <button
                className="swap"
                onClick={() => {
                  setTool('')
                  setPoints([...points].reverse())
                  setGhost(null)
                }}
                title="Swap endpoints"
                aria-label="Swap endpoints"
              >
                <ArrowUpDown size={17} />
              </button>
            </div>
            <div className="algorithm">
              <h3>{many ? 'Algorithms' : 'Algorithm'}</h3>
              {algos.map((id, i) => (
                <div className="chooser" key={i}>
                  <label className="selectBox">
                    <i style={{ background: colors[i] }} />
                    <select
                      value={id}
                      aria-label={'Algorithm ' + (i + 1)}
                      onChange={(e) =>
                        pickAlg(algos.map((other, j) => (i === j ? e.target.value : other)))
                      }
                    >
                      {Object.entries(algorithms).map(([k, v]) => (
                        <option key={k} value={k} disabled={k !== id && algos.includes(k)}>
                          {v[0]}
                        </option>
                      ))}
                    </select>
                    <ChevronsUpDown size={15} />
                  </label>
                  {many && algos.length > 2 && (
                    <button
                      aria-label={'Remove ' + algorithms[id][0]}
                      onClick={() => pickAlg(algos.filter((k) => k !== id))}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
              {!many && <p>{algorithms[algos[0]][1]}</p>}
              {algos.includes('weighted') && (
                <label className="weight">
                  Weight {weight.toFixed(1)}
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.1}
                    value={weight}
                    onChange={(e) => setWeight(Number(e.target.value))}
                  />
                </label>
              )}
              {many && algos.length < 4 && (
                <button
                  className="add"
                  onClick={() =>
                    pickAlg([...algos, Object.keys(algorithms).find((k) => !algos.includes(k))])
                  }
                >
                  <Plus size={16} />
                  Add algorithm
                </button>
              )}
            </div>
            <button
              className="primary"
              disabled={!rows.length || !!error || pending}
              onClick={() => {
                setTool('')
                pb.toggle()
                if (compact) collapse(true)
              }}
            >
              {pb.playing ? (
                <Pause size={16} fill="currentColor" />
              ) : pb.progress === 1 ? (
                <RotateCcw size={17} />
              ) : (
                <Play size={16} fill="currentColor" />
              )}
              {pb.playing
                ? 'Pause'
                : pb.progress === 1
                  ? 'Replay'
                  : pb.progress >= 0
                    ? 'Resume'
                    : many
                      ? 'Run comparison'
                      : 'Run search'}
            </button>
            {rows.length > 0 && (
              <Stats
                rows={rows}
                max={pb.max}
                progress={pb.progress}
                shortest={shortest}
                ghost={ghost}
                open={() => show('stats')}
              />
            )}
            {pending && !error && (
              <p className="searching" role="status">
                Finding a route…
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            {closed.length > 0 && (
              <div className="blockedList">
                {closed.map((c, i) => (
                  <button
                    key={i}
                    title={'Reopen ' + c.name}
                    onClick={() => alter(closed.filter((b) => b !== c))}
                  >
                    <Construction size={16} />
                    <span>{c.name}</span>
                    <Undo2 size={15} />
                  </button>
                ))}
                {closed.length > 1 && <button onClick={() => alter([])}>Reopen all roads</button>}
              </div>
            )}
          </div>
        )}
      </aside>
      {pb.progress >= 0 && rows.length > 0 && <Playback pb={pb} hide={hide} setHide={setHide} />}
      <div className="mapFoot">
        {(snack || tool || (!Number.isFinite(shortest) && rows.length > 0)) && (
          <div role="status" className="notice panel">
            {snack || labels[tool] || 'No route. Reopen a road or move a marker.'}
            {(tool || snack) && (
              <button
                onClick={() => {
                  setTool('')
                  notify('')
                }}
                aria-label="Cancel"
              >
                <X size={16} />
              </button>
            )}
            {closed.length > 0 && !tool && !snack && <button onClick={() => alter([])}>Reopen</button>}
          </div>
        )}
        {!tool && !pending && (
          <div className="panel closureBar">
            {sample && !closed.length && (
              <button onClick={() => alter([sample], true)}>
                <Construction size={18} />
                {sample.name === 'Brooklyn Bridge' ? 'Close Brooklyn Bridge' : 'Simulate a closure'}
              </button>
            )}
            <button
              onClick={() => {
                setTool('block')
                pb.stop()
                if (compact) collapse(true)
              }}
            >
              <Plus size={17} />
              Close road
            </button>
            {!!closed.length && (
              <button onClick={() => alter([])}>
                <Undo2 size={16} />
                Reopen all
              </button>
            )}
          </div>
        )}
      </div>
      <div className="credit">
        {(city !== 'live' || data.approximate) && (
          <>
            <a target="_blank" rel="noreferrer" href="https://openfreemap.org/">
              OpenFreeMap
            </a>{' '}
            ·{' '}
            <a target="_blank" rel="noreferrer" href="https://www.openmaptiles.org/">
              © OpenMapTiles
            </a>{' '}
            ·{' '}
          </>
        )}
        <a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors
        </a>
      </div>
      {modal === 'bench' && <Benchmarks close={close} />}
      {modal === 'help' && <Help close={close} data={data} />}
      {modal === 'city' && <CityDialog current={city} change={switchCity} close={close} />}
      {modal === 'stats' && <Breakdown rows={rows} data={data} shortest={shortest} close={close} />}
      {['start', 'end'].includes(modal) && (
        <PointDialog
          which={modal}
          city={city}
          data={data}
          points={points}
          close={close}
          select={(pt) => choose(modal, pt)}
        />
      )}
    </div>
  )
}

function App() {
  const [dark, theme] = useState(() => localStorage.getItem('waypoint-theme') === 'dark')
  const [entry, put] = useState(null),
    [error, fail] = useState(''),
    [target, go] = useState({ city: 'nyc' })
  const [busy, loading] = useState(true)
  useEffect(() => {
    const ac = new AbortController()
    const { city, custom } = target
    const timeout = setTimeout(() => ac.abort('timeout'), 25000)
    async function open() {
      loading(true)
      fail('')
      try {
        const [raw, map] = custom
          ? [custom.data, custom.data.background || null]
          : await Promise.all(
              ['data', 'maps'].map((k) => readData('/' + k + '/' + city + '.json.gz', ac.signal)),
            )
        ac.signal.throwIfAborted()
        const data = prepare(raw)
        const model = projectCity(data, map)
        let initial
        if (!custom) initial = [preset(data, cities[city].a), preset(data, cities[city].b)]
        else {
          const a = nearest(data, custom.place.center)
          let far = a.id,
            dist = -1
          model.xy.forEach(([x, y], i) => {
            const r = Math.hypot(x - model.xy[a.id][0], y - model.xy[a.id][1])
            if (r > dist && i !== a.id) {
              far = i
              dist = r
            }
          })
          initial = [
            { ...a, name: data.namesByNode.get(a.id) || custom.place.name.split(',')[0] || 'Point A' },
            { id: far, name: data.namesByNode.get(far) || 'Point B' },
          ]
        }
        put({
          data,
          model,
          initial,
          city,
          cityName: custom?.place.name || cities[city].name,
          key: Date.now(),
        })
      } catch {
        if (!ac.signal.aborted || ac.signal.reason === 'timeout')
          fail('Could not open this map. Try again.')
      } finally {
        clearTimeout(timeout)
        if (!ac.signal.aborted || ac.signal.reason === 'timeout') loading(false)
      }
    }
    open()
    return () => {
      clearTimeout(timeout)
      ac.abort()
    }
  }, [target])
  return (
    <main className={dark ? 'dark' : ''}>
      {entry && !busy && !error && (
        <Studio
          entry={entry}
          key={entry.key}
          switchCity={(city, custom) => {
            history.replaceState(null, '', location.pathname)
            go({ city, custom })
          }}
          dark={dark}
          toggleTheme={() => {
            localStorage.setItem('waypoint-theme', dark ? 'light' : 'dark')
            theme(!dark)
          }}
          initialDialog={location.hash === '#benchmarks' ? 'bench' : ''}
        />
      )}
      {(busy || error) && (
        <div className="loading" role="status">
          <img src="/mark.svg" width={46} />
          <h2>Waypoint</h2>
          <p>{error || 'Opening streets…'}</p>
          {error && (
            <>
              <button onClick={() => go({ ...target })}>
                <RefreshCw size={15} /> Retry
              </button>
              <button onClick={() => go({ city: target.city === 'nyc' ? 'london' : 'nyc' })}>
                Open another city
              </button>
            </>
          )}
        </div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')).render(<App />)
