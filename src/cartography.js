// Project a compact city extract onto a local plane. Routing always uses
// geodesic edge lengths, independently of the drawing projection.
export function projectCity(data, map) {
  const [w, s, e, n] = data.bbox
  const x0 = (w + e) / 2,
    y0 = (n + s) / 2,
    sy = 111195,
    sx = sy * Math.cos((y0 * Math.PI) / 180)
  const project = ([x, y]) => [(x - x0) * sx, (y0 - y) * sy]
  const inverse = ([x, y]) => [x / sx + x0, y0 - y / sy]
  const xy = data.nodes.map(project)
  const shape = (lines, closed = false) => {
    const p = new Path2D()
    for (const line of lines) {
      for (let i = 0; i < line.length; i++) {
        const [x, y] = project(line[i])
        if (i === 0) p.moveTo(x, y)
        else p.lineTo(x, y)
      }
      if (closed) p.closePath()
    }
    return p
  }
  const layers = {}
  for (const key of ['water', 'parks', 'blocks']) layers[key] = shape(map?.[key]?.flat() || [], true)
  for (const key of ['streets', 'roads', 'highways', 'rail', 'tunnels'])
    layers[key] = shape(map?.[key] || [])
  layers.connections = new Path2D()
  const streets = []
  data.edges.forEach(([a, b], i) => {
    const [x, y] = xy[a],
      [u, v] = xy[b]
    layers.connections.moveTo(x, y)
    layers.connections.lineTo(u, v)
    let angle = Math.atan2(v - y, u - x)
    if (Math.abs(angle) > Math.PI / 2) angle -= Math.PI
    const name = data.names[data.labels[i]]
    if (name)
      streets.push({ x: (x + u) / 2, y: (y + v) / 2, angle, name, length: Math.hypot(u - x, v - y) })
  })
  streets.sort((a, b) => b.length - a.length)
  const labels = map?.labels.map(([x, y, name, kind]) => [...project([x, y]), name, kind]) || []
  const bounds = map?.bbox || data.bbox
  return {
    xy,
    project,
    inverse,
    layers,
    streets,
    labels,
    live: !map || data.approximate,
    limits: [...project([bounds[0], bounds[3]]), ...project([bounds[2], bounds[1]])],
  }
}

export function fit(points, w, h, offsetX = 0, offsetY = 0, many = false) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  for (const [x, y] of points) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  const width = Math.max(60, w - offsetX),
    height = Math.max(80, h - Math.abs(offsetY))
  const k = Math.min(
    0.85,
    (width * (many ? 0.71 : 0.64)) / Math.max(300, right - left),
    (height * (many ? 0.58 : 0.64)) / Math.max(300, bottom - top),
  )
  return { x: (right + left) / 2, y: (top + bottom) / 2, k }
}
export function viewport(cam, w, h, ox = 0, oy = 0) {
  const { x, y, k } = cam,
    tx = (w + ox) / 2 - x * k,
    ty = (h + oy) / 2 - y * k
  return {
    w,
    h,
    k,
    tx,
    ty,
    toScreen: ([a, b]) => [a * k + tx, b * k + ty],
    toWorld: ([a, b]) => [(a - tx) / k, (b - ty) / k],
  }
}
export function resizeCanvas(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const c = canvas.getContext('2d')
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, w, h)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  return c
}
const day = {
  land: '#eff0ec',
  block: '#e7e8e5',
  water: '#a9dafa',
  park: '#b8e5b6',
  parkLine: '#a4d7a6',
  rail: '#d1d1d3',
  border: '#d6d8d8',
  major: '#fffdf8',
  street: '#ffffff',
  highway: '#ffedbd',
  roadText: '#878a93',
  place: '#606a7b',
  halo: '#ffffffed',
  parkText: '#36844d',
  waterText: '#4389b6',
}
const night = {
  land: '#222831',
  block: '#252d36',
  water: '#102034',
  park: '#213f36',
  parkLine: '#24493d',
  rail: '#283749',
  border: '#232d38',
  major: '#4d5662',
  street: '#37404b',
  highway: '#64584a',
  roadText: '#9ba5b6',
  place: '#cad5e5',
  halo: '#222831e6',
  parkText: '#86bd96',
  waterText: '#70afdc',
}
function stroke(c, p, width, color) {
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke(p)
}
function fill(c, p, color) {
  c.fillStyle = color
  c.fill(p, 'evenodd')
}
const clamp = (n, a, b) => Math.max(a, Math.min(n, b))
const landmarks = {
  nyc: [
    [-74.0134, 40.7127, 'One World Trade Center', 'building'],
    [-74.0049, 40.7064, 'Pier 17', 'building'],
    [-73.9799, 40.6886, 'Barclays Center', 'building'],
    [-73.9868, 40.7016, 'DUMBO', 'district'],
    [-74.0104, 40.7083, 'Financial District', 'district'],
    [-74.0116, 40.7172, 'Tribeca', 'district'],
    [-73.986, 40.6924, 'Downtown Brooklyn', 'district'],
    [-73.9996, 40.702, 'East River', 'water', -0.77],
    [-74.0194, 40.702, 'Hudson River', 'water', -1.22],
    [-73.9917, 40.7079, 'Manhattan Bridge', 'bridge', 0.76],
    [-73.997, 40.706, 'Brooklyn Bridge', 'bridge', 0.74],
  ],
  paris: [
    [2.3364, 48.8606, 'Louvre', 'building'],
    [2.3499, 48.853, 'Notre-Dame', 'building'],
    [2.2945, 48.8583, 'Tour Eiffel', 'building'],
  ],
  london: [
    [-0.1195, 51.5033, 'London Eye', 'building'],
    [-0.1246, 51.5007, 'Big Ben', 'building'],
    [-0.0983, 51.5139, 'St Paul’s Cathedral', 'building'],
  ],
  sf: [
    [-122.4085, 37.7957, 'Chinatown', 'district'],
    [-122.4111, 37.7794, 'Civic Center', 'district'],
  ],
  tokyo: [
    [139.7528, 35.6852, 'Imperial Palace', 'building'],
    [139.7706, 35.6717, 'Ginza', 'district'],
  ],
  tunis: [
    [10.17, 36.797, 'Kasbah', 'district'],
    [10.1797, 36.801, 'Tunis', 'district'],
  ],
}
export function baseMap(canvas, model, view, dark, city, network, avoid) {
  const { layers: L, labels, streets, project } = model
  const { w, h, k, tx, ty, toScreen } = view
  const c = resizeCanvas(canvas),
    p = dark ? night : day
  c.fillStyle = p.land
  c.fillRect(0, 0, w, h)
  c.save()
  c.translate(tx, ty)
  c.scale(k, k)
  const thin = clamp(k * 16, 1.4, 16),
    medium = clamp(k * 24, 2.5, 24),
    thick = clamp(k * 31, 3.2, 32)
  fill(c, L.blocks, p.block)
  fill(c, L.parks, p.park)
  stroke(c, L.parks, 0.65 / k, p.parkLine)
  fill(c, L.water, p.water)
  if (k > 0.1) stroke(c, L.rail, 1 / k, p.rail)
  c.setLineDash([3 / k, 3 / k])
  stroke(c, L.tunnels, 1.4 / k, p.roadText + '80')
  c.setLineDash([])
  if (!model.live) {
    for (const [l, width] of [
      [L.streets, thin],
      [L.roads, medium],
      [L.highways, thick],
    ])
      stroke(c, l, (width + 1.35) / k, p.border)
    stroke(c, L.streets, thin / k, p.street)
    stroke(c, L.roads, medium / k, p.major)
    stroke(c, L.highways, thick / k, p.highway)
  } else {
    stroke(c, L.connections, (medium + 1.6) / k, p.border)
    stroke(c, L.connections, medium / k, p.street)
  }
  if (network) stroke(c, L.connections, 1.8 / k, dark ? '#a9c4fa90' : '#617fd890')
  c.restore()
  const boxes = avoid.map((pt) => {
    const [x, y] = toScreen(pt)
    return [x - 32, y - 42, x + 32, y + 20]
  })
  const namesSeen = new Set()
  // Keep labels off the diagonal bridge stroke and the default route markers.
  if (city === 'nyc' && k > 0.12) {
    const [x, y] = toScreen(project([-73.997, 40.706]))
    boxes.push([x - 30, y - 24, x + 46, y + 31])
  }
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  function label(x, y, text, kind, angle = 0) {
    if (x < 0 || y < 0 || x > w || y > h || !text || namesSeen.has(text)) return
    const park = kind === 'park',
      street = kind === 'street',
      river = kind === 'water',
      bridge = kind === 'bridge'
    const district = kind === 'district' || kind === 'suburb' || kind === 'quarter'
    const poi = kind === 'building' || park
    const normal = !(street || river || bridge || poi)
    let size = river ? 14 : street ? 10.5 : bridge ? 11 : district ? 13 : normal ? 11.5 : 11
    size += k > 0.45 ? 1 : 0
    if (k < 0.12) size -= 1
    c.font =
      (river ? 'italic 500 ' : street ? '500 ' : normal ? '680 ' : '600 ') +
      size +
      'px InterVariable, "Inter Variable", Arial, sans-serif'
    c.letterSpacing = normal ? '1.1px' : river ? '1.4px' : '0px'
    const name = normal ? text.toUpperCase() : text
    const lineW = c.measureText(name).width
    const ww = (lineW * Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)) * size) / 2 + 6
    const hh = (lineW * Math.abs(Math.sin(angle)) + Math.abs(Math.cos(angle)) * size) / 2 + 5
    if (
      x < ww - 3 ||
      x + ww > w + 3 ||
      boxes.some(([a, b, u, v]) => x + ww > a && x - ww < u && y + hh > b && y - hh < v)
    )
      return
    boxes.push([x - ww - (poi ? 18 : 0), y - hh, x + ww, y + hh])
    namesSeen.add(text)
    const color = river ? p.waterText : park ? p.parkText : street || bridge ? p.roadText : p.place
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.lineWidth = street ? 2.6 : 3.5
    c.strokeStyle = river ? p.water : p.halo
    c.strokeText(name, 0, 0)
    c.fillStyle = color
    c.fillText(name, 0, 0)
    if (poi) {
      const left = -lineW / 2 - 10
      c.fillStyle = park ? '#58b669' : '#9480ce'
      c.beginPath()
      c.arc(left, 0, 7.6, 0, 2 * Math.PI)
      c.fill()
      c.fillStyle = 'white'
      c.beginPath()
      if (park) {
        c.moveTo(left, -5)
        c.lineTo(left + 4, 2)
        c.lineTo(left - 4, 2)
        c.fill()
        c.fillRect(left - 1, 1, 2, 3)
      } else {
        c.moveTo(left, -4)
        c.lineTo(left + 4, -1)
        c.lineTo(left - 4, -1)
        c.fill()
        for (const i of [-3, 0, 3]) c.fillRect(left + i - 0.7, 0, 1.4, 3)
        c.fillRect(left - 4, 3.2, 8, 1)
      }
    }
    c.restore()
  }
  if (k > 0.09)
    for (const [x, y, t, kind, a] of landmarks[city] || [])
      label(...toScreen(project([x, y])), t, kind, a)
  for (const [x, y, t, kind] of labels) {
    if (
      t.length > 26 ||
      (kind === 'city' && k > 0.08) ||
      (kind === 'park' && k < 0.13) ||
      (kind === 'neighbourhood' && k < 0.09)
    )
      continue
    if (city === 'nyc' && ['Dumbo', 'Lower Manhattan', 'Whitehall', 'Cadman Plaza Park'].includes(t))
      continue
    label(...toScreen([x, y]), t, kind)
  }
  if (k > 0.12)
    for (const l of streets) {
      if (l.length * k < 24) break
      const name = l.name
        .replace(/ Street$/, ' St')
        .replace(/ Avenue$/, ' Ave')
        .replace(/ Boulevard$/, ' Blvd')
        .replace(/ Road$/, ' Rd')
      if (name.length > 23 || l.length * k < name.length * 3.8) continue
      label(...toScreen([l.x, l.y]), name, 'street', l.angle)
    }
}
export function pathDrawing(
  canvas,
  model,
  view,
  result,
  progress,
  color,
  closed,
  ghost,
  hideSearch,
  dark,
) {
  const c = resizeCanvas(canvas)
  const { xy } = model
  const { k, tx, ty } = view
  c.translate(tx, ty)
  c.scale(k, k)
  const line = (ids) => {
    const p = new Path2D()
    ids.forEach((id, i) => {
      if (i) p.lineTo(...xy[id])
      else p.moveTo(...xy[id])
    })
    return p
  }
  if (ghost?.length) {
    c.setLineDash([6 / k, 6 / k])
    stroke(c, line(ghost), 3.8 / k, '#68768a')
    c.setLineDash([])
  }
  if (result) {
    const { tree, path, visited } = result
    if (progress >= 0 && !hideSearch) {
      const edges = new Path2D()
      const cap = Math.round(visited.length * progress)
      for (let i = 0; i < tree.length && tree[i][2] <= cap; i++) {
        const [a, b] = tree[i]
        edges.moveTo(...xy[a])
        edges.lineTo(...xy[b])
      }
      stroke(c, edges, (dark ? 2.4 : 2.7) / k, color + '99')
      const head = visited[cap - 1]
      if (head != null) {
        c.fillStyle = color
        c.beginPath()
        c.arc(...xy[head], 5 / k, 0, Math.PI * 2)
        c.fill()
      }
    }
    if (path.length) {
      const track = line(path)
      if (progress < 0 || progress >= 1) {
        c.shadowColor = '#06265d43'
        c.shadowBlur = 5
        c.shadowOffsetY = 2
        stroke(c, track, 10.5 / k, dark ? '#151d2d' : '#fff')
        c.shadowBlur = 0
        c.shadowOffsetY = 0
        stroke(c, track, 7.6 / k, color)
        stroke(c, track, 4.3 / k, '#ffffff35')
      } else {
        c.setLineDash([4 / k, 6 / k])
        stroke(c, track, 3 / k, color)
        c.setLineDash([])
      }
    }
  }
  for (const edge of closed) {
    const road = line(edge)
    stroke(c, road, 6 / k, '#fff')
    c.setLineDash([6 / k, 4 / k])
    stroke(c, road, 4.5 / k, '#ea493e')
    c.setLineDash([])
  }
}
