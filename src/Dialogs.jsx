import { useEffect, useRef, useState } from 'react'
import {
  X,
  Search,
  MapPin,
  ArrowUpRight,
  Check,
  LocateFixed,
  Globe2,
  Landmark,
  ChartNoAxesCombined,
  Compass,
  Map as MapIcon,
  MousePointer2,
  Construction,
} from 'lucide-react'
import { cities, algorithms, count, REPO, nearest, preset } from './catalog.js'
import { findArea, loadArea } from './mapClient.js'

export function Dialog({ title, children, close, wide = false }) {
  const el = useRef()
  useEffect(() => {
    const d = el.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      className={wide ? 'wide' : ''}
      ref={el}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
    >
      <div className="dialogBody">
        <header>
          <h2>{title}</h2>
          <button className="circle" onClick={close} aria-label="Close dialog">
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function CityDialog({ current, close, change }) {
  const [query, set] = useState(''),
    [live, setLive] = useState([]),
    [msg, note] = useState(''),
    [busy, loading] = useState(false)
  const controller = useRef()
  useEffect(() => () => controller.current?.abort(), [])
  async function run(place) {
    controller.current?.abort()
    const req = new AbortController()
    controller.current = req
    loading(true)
    try {
      if (place) {
        note('Loading streets…')
        const data = await loadArea(place.center, req.signal)
        if (req.signal.aborted) return
        change('live', { data, place })
      } else {
        note('Searching…')
        const rows = await findArea(query, req.signal)
        if (req.signal.aborted) return
        setLive(rows)
        note(rows.length ? '' : 'No matching places.')
      }
    } catch (e) {
      if (!req.signal.aborted) note(e.message)
    } finally {
      if (!req.signal.aborted) loading(false)
    }
  }
  const filtered = Object.entries(cities).filter(([, v]) =>
    (v.name + ' ' + v.country).toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <Dialog title="Choose a city" close={close}>
      <form
        className="search"
        onSubmit={(e) => {
          e.preventDefault()
          run()
        }}
      >
        <Search size={17} />
        <input
          autoFocus
          aria-label="Search cities"
          value={query}
          onChange={(e) => {
            controller.current?.abort()
            loading(false)
            set(e.target.value)
            note('')
            setLive([])
          }}
          placeholder="Search a city or place"
        />
        <button disabled={busy || !query.trim()}>Search</button>
      </form>
      {filtered.length > 0 && (
        <>
          <h3>Included maps</h3>
          <div className="list">
            {filtered.map(([id, c]) => (
              <button key={id} onClick={() => change(id)}>
                <MapIcon size={18} />
                <span>
                  {c.name}
                  <small>{c.country}</small>
                </span>
                {current === id && <Check size={18} />}
              </button>
            ))}
          </div>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
      {live.length > 0 && (
        <div className="list">
          {live.map((p, i) => (
            <button key={i} disabled={busy} onClick={() => run(p)}>
              <Globe2 size={17} />
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      )}
      <p className="footnote">
        The six city examples load locally. Pressing Search sends your query to Photon. Choosing a live
        result requests nearby streets from Overpass. If unavailable, OpenFreeMap tiles supply an
        approximate network.
      </p>
    </Dialog>
  )
}
export function PointDialog({ which, close, select, data, city, points }) {
  const [query, set] = useState('')
  const q = query.trim().toLowerCase()
  const names = [...data.named.keys()]
    .filter((n) => n.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        Number(b.toLowerCase().startsWith(q)) - Number(a.toLowerCase().startsWith(q)) ||
        a.localeCompare(b),
    )
    .slice(0, 8)
  const from = data.nodes[points[which === 'start' ? 0 : 1].id]
  const options = cities[city]
    ? [cities[city].a, cities[city].b].filter((p) => p[0].toLowerCase().includes(q))
    : []
  return (
    <Dialog title={which === 'start' ? 'Starting point' : 'Destination'} close={close}>
      <div className="search">
        <Search size={17} />
        <input
          autoFocus
          value={query}
          aria-label="Find a street"
          onChange={(e) => set(e.target.value)}
          placeholder="Find a street in this area"
        />
      </div>
      <button className="chooseMap" onClick={() => select(null)}>
        <LocateFixed size={18} /> Choose on map
      </button>
      <div className="list">
        {options.map((p) => (
          <button key={p[0]} onClick={() => select(preset(data, p))}>
            <Landmark size={17} />
            {p[0]}
          </button>
        ))}
        {names.map((name) => (
          <button
            key={name}
            onClick={() =>
              select({
                ...nearest(
                  data,
                  from,
                  data.named.get(name).flatMap((i) => data.edges[i]),
                ),
                name,
              })
            }
          >
            <MapPin size={17} />
            {name}
          </button>
        ))}
      </div>
      {!names.length && !options.length && <p>No matching streets in this area.</p>}
      <p className="footnote">
        Street matches use the nearest point along the selected road. Drag either marker for precise
        placement.
      </p>
    </Dialog>
  )
}
export function Benchmarks({ close }) {
  const [bench, update] = useState()
  useEffect(() => {
    fetch('/benchmark.json')
      .then((r) => r.json())
      .then(update)
      .catch(() => update(null))
  }, [])
  const c = bench?.closures
  const sorted = bench?.algorithms.slice().sort((a, b) => a.medianExpanded - b.medianExpanded)
  return (
    <Dialog wide title="Benchmarks" close={close}>
      {bench ? (
        <>
          <p className="lead">
            {count(bench.runs)} searches on {count(bench.routes)} routes across {bench.cities.length}{' '}
            city networks.
          </p>
          <div className="story">
            <ChartNoAxesCombined />
            <p>
              A* expanded fewer nodes than Dijkstra on every route. The median reduction was{' '}
              <strong>{(100 * bench.astarVsDijkstra.medianReduction).toFixed(1)}%</strong>. Both found
              the shortest distance every time.
            </p>
          </div>
          <div className="tableScroll">
            <table>
              <thead>
                <tr>
                  <th>Algorithm</th>
                  <th>Expansions</th>
                  <th>Time</th>
                  <th>Shortest</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {algorithms[r.id][0]}
                      {r.id === 'weighted' ? ' (1.5)' : ''}
                    </td>
                    <td>
                      <span
                        className="measure"
                        style={{
                          '--bar': (r.medianExpanded / sorted.at(-1).medianExpanded) * 100 + '%',
                        }}
                      >
                        {count(r.medianExpanded)}
                      </span>
                    </td>
                    <td>{r.medianMs.toFixed(2)} ms</td>
                    <td>
                      {count(r.optimal)}/{count(r.runs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="footnote">
            Median expansions and search time on {bench.environment.node} (Node.js,{' '}
            {bench.environment.platform}). Shortest counts matches to an independent reference. Playback
            and drawing are excluded.
          </p>
          <h4>Does reusing a search help?</h4>
          <p>
            After a single road segment closed, D* Lite repaired the route faster than restarting A* in{' '}
            {c.dstarFaster} of {c.cases} trials. Including the first search, it was faster in{' '}
            {c.dstarFasterIncludingInitial}. {c.unreachable} closures left no route.
          </p>
        </>
      ) : (
        <p>
          {bench === null
            ? 'Results unavailable. See the archived benchmark on GitHub.'
            : 'Loading results…'}
        </p>
      )}
      <a className="out" href={REPO + '/tree/main/benchmarks'} target="_blank" rel="noreferrer">
        Method and raw results <ArrowUpRight size={16} />
      </a>
    </Dialog>
  )
}
export function Help({ close, data }) {
  return (
    <Dialog title="About Waypoint" close={close}>
      <p>
        See how a search finds a path through a city. This map contains {count(data.nodes.length)} road
        points and {count(data.edges.length)} connections.
      </p>
      <div className="tips">
        <p>
          <MousePointer2 />
          <span>
            <strong>Choose a route</strong>Drag the markers or tap the map twice for a new start and
            destination. Search by street from either field.
          </span>
        </p>
        <p>
          <Compass />
          <span>
            <strong>Compare searches</strong>Choose up to four algorithms. Each advances by the same
            number of expansions per frame. Use Space to pause or replay and the arrow keys on the
            timeline to step.
          </span>
        </p>
        <p>
          <Construction />
          <span>
            <strong>Change the network</strong>Close a segment and compare the detour. On the New York
            example, try closing the whole Brooklyn Bridge.
          </span>
        </p>
      </div>
      <p className="footnote">
        An educational simulation. The graphs treat roads as two-way, use distance in meters and omit
        traffic and turn restrictions. The map may show streets outside the routing area. Unsuitable for
        navigation.
      </p>
      <p className="footnote">
        By Yassine Kraiem. Based on{' '}
        <a href="https://github.com/honzaap/Pathfinding" target="_blank" rel="noreferrer">
          Jan Pánek’s Pathfinding
        </a>
        . Map data © OpenStreetMap contributors.
      </p>
      <a className="out" href={REPO} target="_blank" rel="noreferrer">
        View on GitHub <ArrowUpRight size={16} />
      </a>
    </Dialog>
  )
}
