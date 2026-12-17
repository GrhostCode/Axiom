// Plot ranges refer to the original viewport. Resizing changes its visible extent.
export function plotView(n, c) {
  const width = c.clientWidth || 1,
    height = c.clientHeight || 1
  const sx =
    ((n.plotWidth || width) * (n.magnify || 1) * (n.zoomX || 1)) /
    (2 * (n.range || 6.28))
  const sy =
    ((n.plotHeight || height) * (n.magnify || 1) * (n.zoomY || 1)) /
    (2 * (n.vertical || 3))
  return { sx, sy, range: width / (2 * sx), vertical: height / (2 * sy) }
}
export function axisAt(n, c, e) {
  const { range, vertical } = plotView(n, c),
    box = c.getBoundingClientRect()
  const zeroX = (box.width * (1 - (n.offset || 0) / range)) / 2,
    zeroY = (box.height * (1 + (n.center || 0) / vertical)) / 2
  const dx =
    zeroX < 0 || zeroX > box.width
      ? Infinity
      : Math.abs(e.clientX - box.left - zeroX)
  const dy =
    zeroY < 0 || zeroY > box.height
      ? Infinity
      : Math.abs(e.clientY - box.top - zeroY)
  if (Math.min(dx, dy) > 8 || Math.max(dx, dy) < 5) return ''
  return dy < dx ? 'x' : 'y'
}
export function wave(
  c,
  fn,
  color,
  range = 6.28,
  offset = 0,
  vertical = 3,
  center = 0,
  implicit = false,
  all = null,
  options = {},
  overlay = false,
) {
  if (all?.length) {
    all.forEach((s, i) =>
      wave(
        c,
        s.fn,
        s.color,
        range,
        offset,
        vertical,
        center,
        s.implicit,
        null,
        options,
        i > 0,
      ),
    )
    if (options.point && Number.isFinite(options.point[1])) {
      const [x, y, index] = options.point,
        g = c.getContext('2d')
      g.beginPath()
      g.arc(
        (c.width * (1 + (x - offset) / range)) / 2,
        (c.height * (1 - (y - center) / vertical)) / 2,
        8,
        0,
        Math.PI * 2,
      )
      g.fillStyle = all[index].color
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = '#17191e'
      g.stroke()
    }
    return
  }
  let g = c.getContext('2d'),
    w = overlay ? c.width : (c.width = 2 * c.clientWidth),
    h = overlay ? c.height : (c.height = 2 * c.clientHeight)
  if (!w || !h) return
  let X = (x) => w / 2 + ((x - offset) * w) / (2 * range),
    Y = (y) => h / 2 - ((y - center) * h) / (2 * vertical)
  g.font = '20px Inter Variable'
  g.fillStyle = '#90969f'
  g.lineWidth = 1.3
  if (!overlay)
    for (let k = 0; k < 2; k++) {
      let r = k ? vertical : range,
        o = k ? center : offset,
        step = 2 ** Math.ceil(Math.log2((r * 160) / (k ? h : w)))
      for (
        let i = Math.ceil((o - r) / step), count = 0;
        i <= (o + r) / step && count++ < 512;
        i++
      ) {
        let v = i * step
        if (i && options.plotGrid === false && !options.labels) continue
        g.strokeStyle = i
          ? options.plotGrid === false
            ? 'transparent'
            : '#878da22e'
          : c.dataset.axis === (k ? 'x' : 'y')
            ? options.accent || '#74dfbf'
            : '#929aaa99'
        g.beginPath()
        if (k) {
          g.moveTo(0, Y(v))
          g.lineTo(w, Y(v))
          if (options.labels !== false && i && Y(v) > 16)
            g.fillText(
              +v.toFixed(3),
              Math.max(4, Math.min(w - 40, X(0) + 10)),
              Y(v) + 6,
            )
        } else {
          g.moveTo(X(v), 0)
          g.lineTo(X(v), h)
          if (options.labels !== false && i && X(v) > 13 && X(v) < w - 12)
            g.fillText(
              +v.toFixed(3),
              X(v) - 7,
              Math.min(h - 6, Math.max(21, Y(0) + 26)),
            )
        }
        g.stroke()
      }
    }
  if (implicit) {
    // Trace the zero contour of left side minus right side, row by row.
    let stride = 6,
      prev = []
    g.beginPath()
    for (let j = 0; j < h + stride; j += stride) {
      const row = []
      for (let i = 0; i < w + stride; i += stride) {
        const k = i / stride,
          v = fn(
            offset + ((2 * i) / w - 1) * range,
            center + (1 - (2 * j) / h) * vertical,
          )
        row.push(v)
        if (!i || !j) continue
        const corners = [
          [i - stride, j - stride, prev[k - 1]],
          [i, j - stride, prev[k]],
          [i, j, v],
          [i - stride, j, row[k - 1]],
        ]
        let hits = []
        for (let m = 0; m < 4; m++) {
          const [x, y, a] = corners[m],
            [u, t, b] = corners[(m + 1) % 4]
          if (Number.isFinite(a) && Number.isFinite(b) && a < 0 !== b < 0) {
            const f = a / (a - b)
            hits.push([x + (u - x) * f, y + (t - y) * f])
          }
        }
        for (let m = 1; m < hits.length; m += 2) {
          g.moveTo(...hits[m - 1])
          g.lineTo(...hits[m])
        }
      }
      prev = row
    }
    g.strokeStyle = color
    g.lineWidth = options.lineWidth * 2 || 4.5
    g.lineCap = 'round'
    g.stroke()
    return
  }
  let p = new Path2D(),
    prev
  for (let i = 0; i <= w; i += 2) {
    let y = Y(fn(offset + ((2 * i) / w - 1) * range))
    if (!Number.isFinite(y)) {
      prev = undefined
      continue
    }
    if (prev == null || Math.abs(prev - y) > h) p.moveTo(i, y)
    else p.lineTo(i, y)
    prev = y
  }
  g.strokeStyle = color
  g.shadowColor = color + '55'
  g.shadowBlur = 9
  g.lineWidth = options.lineWidth * 2 || 4.6
  g.stroke(p)
  g.shadowBlur = 0
  if (options.shading === false) return
  p.lineTo(w, Y(0))
  p.lineTo(0, Y(0))
  let grad = g.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, color + '48')
  grad.addColorStop(0.5, color + '05')
  grad.addColorStop(1, color + '48')
  g.fillStyle = grad
  g.fill(p)
}
export function mesh(fn, N = 48, r = 5) {
  let v = [],
    f = []
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      let x = ((2 * i) / N - 1) * r,
        y = ((2 * j) / N - 1) * r,
        z = fn(x, y),
        k = v.length
      v.push([x, y, Number.isFinite(z) ? z : 0])
      if (i && j) f.push([k - N - 2, k - N - 1, k], [k - N - 2, k, k - 1])
    }
  return { v, f }
}
export function surface(
  c,
  fn,
  n,
  angle = n.angle ?? 0.58,
  all = null,
  options = {},
) {
  let g = c.getContext('2d'),
    w = (c.width = 2 * c.clientWidth),
    h = (c.height = 2 * c.clientHeight)
  let scale = n.magnify || 1
  g.translate(w / 2, h / 2)
  // Keep the projection fixed and center it within the new clipping rectangle.
  if (c.closest('article.surface')) {
    if (n.plotWidth) w = 2 * n.plotWidth
    if (n.plotHeight) h = 2 * n.plotHeight
  }
  g.scale(scale, scale)
  g.translate(-w / 2, -h / 2)
  let r = n.range || 5,
    count = Number(options.resolution || 52),
    layers = (all || [{ fn }]).map((s) => ({
      ...mesh(s.fn, count, r),
      color: s.color,
    })),
    a = Math.sin(angle),
    b = Math.cos(angle),
    tilt = n.tilt ?? 0.53
  let zmax = Math.max(
    2.6,
    ...layers.map(({ v }) => Math.max(...v.map((t) => Math.abs(t[2])))),
  )
  function project([x, y, z]) {
    let d = (x * a + y * b) / r
    return [
      w * (0.5 + (0.335 * (x * b - y * a)) / r),
      h *
        (0.51 +
          0.39 * d * Math.sin(tilt) -
          ((0.31 * z) / zmax) * Math.cos(tilt)),
      d,
      z,
    ]
  }
  function line(p, q) {
    g.beginPath()
    g.moveTo(...project(p).slice(0, 2))
    g.lineTo(...project(q).slice(0, 2))
    g.stroke()
  }
  g.strokeStyle = '#acb7d02d'
  g.lineWidth = 1.3
  if (options.floorGrid !== false)
    for (let i = -4; i <= 4; i++) {
      line([-r, (r * i) / 4, -zmax], [r, (r * i) / 4, -zmax])
      line([(r * i) / 4, -r, -zmax], [(r * i) / 4, r, -zmax])
    }
  g.fillStyle = '#aab1c4'
  g.font = 'italic 24px serif'
  for (let [x, y, z, t] of [
    [r, 0, -zmax, 'x'],
    [0, r, -zmax, 'y'],
    [0, 0, zmax, 'z'],
  ]) {
    g.strokeStyle = '#bfc8e570'
    line([0, 0, -zmax], [x, y, z])
    let p = project([x, y, z])
    g.fillText(t, p[0] + 6, p[1] + (z > 0 ? -12 : 24))
  }
  const cells = []
  for (const layer of layers) {
    const pts = layer.v.map(project),
      d = count + 1
    for (let i = d + 1; i < pts.length; i++)
      if (i % d) {
        const cell = [pts[i - d - 1], pts[i - d], pts[i], pts[i - 1]]
        cell.depth = cell.reduce(
          (a, p) =>
            a +
            p[2] * Math.cos(tilt) +
            ((p[3] * 0.795) / zmax) * Math.sin(tilt),
          0,
        )
        if (layers.length > 1) cell.tint = layer.color
        cells.push(cell)
      }
  }
  cells.sort((a, b) => a.depth - b.depth)
  g.lineJoin = 'round'
  for (let cell of cells) {
    let t = cell.reduce((s, p) => s + p[3], 0) / 4 / zmax,
      hue = 224 - t * 91
    g.beginPath()
    for (let [x, y] of cell) g.lineTo(x, y)
    g.closePath()
    g.fillStyle = 'hsl(' + hue + ' 61% ' + (28 + t * 15) + '%)'
    if (cell.tint) g.fillStyle = cell.tint + '80'
    g.fill()
    g.lineWidth = 1.35
    g.strokeStyle = cell.tint || 'hsl(' + hue + ' 95% ' + (69 + t * 9) + '%)'
    g.stroke()
  }
}
