// Visibility graph around padded card corners. The center of the stroke
// stays outside each rectangle, including when it runs along a tangent.
const distance = ([x, y], [u, v]) => Math.hypot(x - u, y - v)
const inside = ([x, y], [l, t, r, b]) => x > l && x < r && y > t && y < b
function crosses(a, b, rect) {
  let lo = 0,
    hi = 1
  for (let i = 0; i < 2; i++) {
    const d = b[i] - a[i]
    if (!d) {
      if (a[i] <= rect[i] || a[i] >= rect[i + 2]) return false
      continue
    }
    const s = (rect[i] - a[i]) / d,
      t = (rect[i + 2] - a[i]) / d
    lo = Math.max(lo, Math.min(s, t))
    hi = Math.min(hi, Math.max(s, t))
    if (hi - lo < 1e-8) return false
  }
  return true
}
function outside(p, rects) {
  if (!rects.some((r) => inside(p, r))) return p
  const alternatives = rects.flatMap(([l, t, r, b]) => [
    [l, p[1]],
    [r, p[1]],
    [p[0], t],
    [p[0], b],
    [l, t],
    [r, b],
    [l, b],
    [r, t],
  ])
  return (
    alternatives
      .filter((q) => !rects.some((r) => inside(q, r)))
      .sort((a, b) => distance(a, p) - distance(b, p))[0] || p
  )
}
function via(a, b, rects, elbow) {
  const clear = (p, q) => !rects.some((r) => crosses(p, q, r))
  if ((!elbow || a[0] === b[0] || a[1] === b[1]) && clear(a, b)) return [a, b]
  const pts = [
    a,
    b,
    ...rects
      .flatMap(([l, t, r, b]) => [
        [l, t],
        [l, b],
        [r, t],
        [r, b],
      ])
      .filter((p) => !rects.some((r) => inside(p, r))),
  ]
  const dist = pts.map(() => Infinity),
    prev = [],
    done = new Set()
  dist[0] = 0
  while (true) {
    let i = -1
    for (let j = 0; j < pts.length; j++)
      if (!done.has(j) && dist[j] < (i < 0 ? Infinity : dist[i])) i = j
    if (i < 0) return [a, b]
    if (i === 1) break
    done.add(i)
    for (let j = 1; j < pts.length; j++) {
      if (done.has(j)) continue
      let p = pts[i],
        q = pts[j],
        corner
      let cost = dist[i] + distance(p, q) + 3
      if (cost >= dist[j]) continue
      if (elbow && p[0] !== q[0] && p[1] !== q[1]) {
        corner = [
          [p[0], q[1]],
          [q[0], p[1]],
        ].find((t) => clear(p, t) && clear(t, q))
        if (!corner) continue
        cost = dist[i] + distance(p, corner) + distance(corner, q) + 6
      } else if (!clear(p, q)) continue
      if (cost < dist[j]) {
        dist[j] = cost
        prev[j] = [i, corner]
      }
    }
  }
  let path = [b]
  for (let i = 1; i;) {
    let [j, c] = prev[i]
    if (c) path.unshift(c)
    path.unshift(pts[j])
    i = j
  }
  return path
}
const dirs = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }
function lerp(a, b, f) {
  return a.map((v, i) => v + (b[i] - v) * f)
}
function smooth(points, curve, hard, clearance) {
  let str = 'M' + points[0]
  for (let i = 1; i < points.length - 1; i++) {
    let a = points[i - 1],
      b = points[i],
      c = points[i + 1],
      l = distance(a, b),
      r = distance(b, c)
    const rad = Math.min(clearance * 0.85, l * 0.46, r * 0.46)
    if (curve && rad && hard.includes(b) && distance(a, c) > 0) {
      // Meet the draggable point with the same tangent on both sides.
      let f = (rad * 0.45) / distance(a, c),
        tangent = [(c[0] - a[0]) * f, (c[1] - a[1]) * f]
      const before = b.map((x, i) => x - tangent[i]),
        after = b.map((x, i) => x + tangent[i])
      str +=
        ' L' +
        lerp(b, a, rad / l) +
        ' Q' +
        before +
        ' ' +
        b +
        ' Q' +
        after +
        ' ' +
        lerp(b, c, rad / r)
      continue
    }
    if (!curve || !rad || hard.includes(b)) {
      str += ' L' + b
      continue
    }
    str += ' L' + lerp(b, a, rad / l) + ' Q' + b + ' ' + lerp(b, c, rad / r)
  }
  return str + ' L' + points.at(-1)
}
export function route(pair, edge, nodes, style, original) {
  const [a, b] = pair.map((v) => v.point)
  const boxes = nodes.map((n) => [
    n.x - 17,
    n.y - 17,
    n.x + n.w + 17,
    n.y + n.h + 17,
  ])
  const obstacles = boxes.filter(
    (_, i) => !edge.slice(0, 2).includes(nodes[i].id),
  )
  const [da, db] = pair.map((v) => dirs[v.side])
  const manual = edge[5] || []
  // Preserve direct curves in unobstructed gaps between facing ports.
  const facing =
    da[0] === -db[0] &&
    da[1] === -db[1] &&
    da[0] * (b[0] - a[0]) + da[1] * (b[1] - a[1]) >= 24
  if (
    !manual.length &&
    facing &&
    obstacles.every(
      ([l, t, r, u]) =>
        Math.max(a[0], b[0]) < l ||
        Math.min(a[0], b[0]) > r ||
        Math.max(a[1], b[1]) < t ||
        Math.min(a[1], b[1]) > u,
    )
  )
    return { d: original, pins: [] }
  // Shrink the margin when the endpoint faces a narrow corridor.
  let clearance = 17
  for (const [i, p] of [a, b].entries()) {
    for (const n of nodes) {
      if (n.id === edge[i]) continue
      const gap = Math.max(
        n.x - p[0],
        p[0] - n.x - n.w,
        n.y - p[1],
        p[1] - n.y - n.h,
      )
      if (gap > 0) clearance = Math.min(clearance, gap * 0.42)
    }
  }
  const lead = (p, d) => p.map((x, i) => x + clearance * 1.1 * d[i])
  const start = lead(a, da),
    end = lead(b, db)
  const rects = nodes
    .map((n) => [
      n.x - clearance,
      n.y - clearance,
      n.x + n.w + clearance,
      n.y + n.h + clearance,
    ])
    .filter((r) => !inside(start, r) && !inside(end, r))
  const pins = manual.map((p) => outside(p, rects))
  const stops = [start, ...pins, end],
    points = [a, start]
  for (let i = 1; i < stops.length; i++)
    points.push(
      ...via(stops[i - 1], stops[i], rects, style === 'Elbow').slice(1),
    )
  points.push(b)
  return { d: smooth(points, style === 'Curve', pins, clearance), pins }
}
