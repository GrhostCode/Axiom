import { deviceFields, deviceValues, logicValue } from './devices.js'
import { ports, outputFor, comparisons, transforms } from './blocks.js'
import {
  calculate,
  oscillate,
  readWait,
  recordWait,
  hasDelay,
  maxWaitSeconds,
  minWiredDelay,
} from './signals.js'
import { create, all } from 'mathjs/number'
const math = create(all, { matrix: 'Array' })
export const uid = () => crypto.randomUUID()
export const types = {
  wait: ['Timer', 'Wait', '#e9abf8', '', 265, 191],
  bool: ['ToggleRight', 'Boolean', '#c4a4ff', '', 198, 112],
  boolean: ['Binary', 'Boolean gate', '#c4a4ff', '', 267, 190],
  led: ['Lightbulb', 'RGB LED', '#f5cc72', '', 258, 292],
  tone: ['AudioLines', 'Tone', '#82caff', '', 330, 365],
  variable: ['SlidersHorizontal', 'Variable', '#65ddba', 'a', 218, 146],
  function: ['ChartSpline', 'Function', '#66e2bf', 'a*sin(b*x)', 366, 348],
  surface: ['Box', '3D surface', '#aa93ff', 'sin(sqrt(x^2+y^2))', 350, 370],
  note: ['FileText', 'Markdown', '#edba70', 'Write a note…', 310, 180],
  equation: ['Sigma', 'Equation', '#a89aff', '\\int_0^1 x^2\\,dx', 295, 150],
  block: ['Workflow', 'Flow block', '#82b9ff', 'Start here', 202, 112],
  decision: ['GitBranch', 'Decision', '#eab96c', 'Ready?', 214, 120],
  table: [
    'Table2',
    'Table',
    '#74d6bf',
    'Day,Visits\nMon,12\nTue,28\nWed,19\nThu,34',
    302,
    240,
  ],
  chart: ['ChartColumn', 'Chart', '#83afff', 'A,4\nB,7\nC,5\nD,9', 310, 238],
  kanban: [
    'Columns3',
    'Kanban',
    '#b29bff',
    'To do|Outline\nDoing|Research\nDone|Plan',
    425,
    215,
  ],
  timeline: [
    'GanttChart',
    'Gantt',
    '#eca580',
    'Design,0,3\nBuild,2,6\nTest,7,3',
    340,
    218,
  ],
  circuit: ['CircuitBoard', 'Circuit', '#67dcca', 'V,R,C', 294, 166],
  custom: ['Boxes', 'Custom block', '#bd9cff', '', 330, 173],
  inlet: ['LogIn', 'Input', '#72dfba', '', 202, 132],
  outlet: ['LogOut', 'Output', '#bc9afe', '', 208, 140],
  condition: ['Split', 'If / Else', '#f1b777', '', 268, 262],
  transform: ['Activity', 'Math function', '#82baff', '', 264, 154],
  oscillator: ['AudioWaveform', 'Oscillator', '#85baff', '', 306, 197],
  operation: ['Calculator', 'Arithmetic', '#f5bc74', '', 254, 183],
  physics: ['Orbit', 'Pendulum', '#f3a48b', '2', 264, 260],
  code: [
    'CodeXml',
    'JavaScript',
    '#9bbaff',
    'return inputs.map(x => x * 2)',
    314,
    193,
  ],
  drawing: ['Pencil', 'Drawing', '#df9dda', '', 336, 246],
}
export function node(kind, x, y, title, text, extra = {}) {
  let [, label, color, content, w, h] = types[kind]
  return {
    id: uid(),
    kind,
    x,
    y,
    title: title || label,
    text: text ?? content,
    w,
    h,
    color,
    value: 1,
    min: kind === 'inlet' ? -5 : 0,
    max: 5,
    step: 0.1,
    ...(kind === 'operation'
      ? { op: 'multiply', A: 0, B: 1 }
      : kind === 'oscillator'
        ? { min: -5, max: 5, rate: 5, motion: 'linear' }
        : {}),
    ...(kind === 'condition'
      ? { test: 'gt', A: 0, B: 0, Then: true, Else: false }
      : kind === 'transform'
        ? { fnName: 'sin', value: 0 }
        : {}),
    ...(kind === 'wait' ? { seconds: 1, value: 0 } : {}),
    ...(kind === 'bool' ? { value: 0 } : {}),
    ...(kind === 'boolean' ? { gate: 'and', A: 0, B: 0 } : {}),
    ...(Object.hasOwn(deviceFields, kind)
      ? Object.fromEntries(
          Object.entries(deviceFields[kind]).map(([key, [value]]) => [
            key,
            value,
          ]),
        )
      : {}),
    ...(kind === 'tone' ? { waveform: 'sine', muted: false } : {}),
    ...extra,
  }
}
export function board(title, folder, nodes = [], edges = []) {
  return {
    title,
    folder,
    id: uid(),
    nodes,
    edges: edges.map(([a, b]) => [nodes[a].id, nodes[b].id]),
  }
}
export function demo() {
  let a = node('variable', 0, 68, 'Amplitude', 'a', { value: 1.5, max: 3 }),
    b = node('variable', 0, 310, 'Frequency', 'b', {
      value: 2,
      max: 4,
      color: '#92a9ff',
    })
  let f = node('function', 293, 0, 'Sine wave'),
    s = node('surface', 732, 94, 'Wave surface', 'f(sqrt(x^2+y^2))')
  let note = node(
    'note',
    293,
    416,
    'Observations',
    'Increasing **frequency** packs more waves into the same space. **Amplitude** controls the height.\n\n#math  #waves',
    { w: 366, h: 174 },
  )
  let w = board(
    'Wave playground',
    'Mathematics',
    [a, b, f, s, note],
    [
      [0, 2],
      [1, 2],
      [2, 3],
      [2, 4],
    ],
  )
  w.star = true
  let p = board(
    'Parametric studies',
    'Mathematics',
    [
      node('function', 0, 0, 'Harmonics', 'sin(x)+0.4*sin(3*x)'),
      node('surface', 450, 0, 'Interference', 'f(x)*cos(y)'),
    ],
    [[0, 1]],
  )
  let d = board(
    'Research plan',
    'Projects',
    [node('kanban', 0, 0), node('timeline', 500, 0, 'Schedule')],
    [[0, 1]],
  )
  return [
    w,
    p,
    board(
      'Linear algebra',
      'Mathematics',
      [
        node('equation', 0, 0, 'Eigenvectors', 'A\\vec{v}=\\lambda\\vec{v}'),
        node('note', 380, 0, 'Reading list', 'See [[Parametric studies]]'),
      ],
      [[0, 1]],
    ),
    d,
    board(
      'System design',
      'Projects',
      [
        node('block', 0, 0, 'Input', 'Sensor'),
        node('decision', 290, 0, 'Check', 'Valid data?'),
        node('block', 600, 0, 'Output', 'Dashboard'),
      ],
      [
        [0, 1],
        [1, 2],
      ],
    ),
    board('Field notes', 'Notes', [
      node(
        'note',
        0,
        0,
        'Experiments',
        '## Waves\nSee [[Wave playground]] for an interactive model.',
        { h: 225 },
      ),
    ]),
  ]
}

const builtins = new Set(
  'sin cos tan asin acos atan atan2 sqrt abs exp log log10 floor ceil round min max sign sinh cosh tanh pow mod sec csc cot asin acos acot asec acsc asinh acosh atanh log2 cbrt nthRoot hypot fix erf gamma factorial'.split(
    ' ',
  ),
)
export function outputName(m) {
  return m.kind === 'variable'
    ? m.text
    : m.kind === 'code'
      ? 'result'
      : m.kind === 'function'
        ? m.symbol || 'f'
        : null
}
export function expression(n) {
  return n.kind === 'variable'
    ? n.formula
    : ['function', 'surface', 'physics'].includes(n.kind)
      ? n.text
      : null
}
function analyzeLine(n) {
  let expr = expression(n)
  if (expr == null || (n.kind === 'variable' && !expr)) return null
  if (!expr.trim()) throw Error('Enter an expression')
  let label = null,
    implicit = false
  if (['function', 'surface'].includes(n.kind)) {
    expr = expr
      .replaceAll('−', '-')
      .replaceAll('×', '*')
      .replaceAll('÷', '/')
      .replaceAll('²', '^2')
      .replaceAll('³', '^3')
      .replaceAll('π', ' pi ')
      .replace(/\|([^|]+)\|/g, 'abs($1)')
    const parts = expr.split(/(?<![<>!=])=(?!=)/)
    if (parts.length > 2) throw Error('Enter one equation per graph')
    if (parts.length === 2) {
      let [lhs, rhs] = parts.map((s) => s.trim())
      if (!lhs || !rhs) throw Error('Complete both sides of the equation')
      let head = lhs.replace(/\s/g, '')
      if (n.kind === 'surface') {
        if (!/^(z|[A-Za-z]+\(x,y\))$/.test(head))
          throw Error('Use z = an expression in x and y')
        label = head
        expr = rhs
      } else if (
        (/^[A-Za-z]+\(x\)$/.test(head) && !builtins.has(head.split('(')[0])) ||
        (head === 'y' && !/\by\b/.test(rhs))
      ) {
        label = head
        expr = rhs
      } else {
        implicit = true
        expr = '(' + lhs + ')-(' + rhs + ')'
      }
    }
  }
  let tree = math.parse(expr),
    inputs = new Map()
  tree.traverse((t, path, parent) => {
    if (
      ![
        'OperatorNode',
        'ConstantNode',
        'SymbolNode',
        'FunctionNode',
        'ParenthesisNode',
        'ConditionalNode',
      ].includes(t.type) ||
      (t.isOperatorNode &&
        ![
          '+',
          '-',
          '/',
          '*',
          '^',
          '%',
          '!',
          '<',
          '<=',
          '>',
          '>=',
          '==',
          '!=',
          'and',
          'or',
          'xor',
          'not',
        ].includes(t.op)) ||
      (t.isFunctionNode && !t.fn.isSymbolNode)
    )
      throw Error('Unsupported expression')
    if (!t.isSymbolNode) return
    let name = t.name,
      call = path === 'fn' && parent.isFunctionNode
    if (call && builtins.has(name)) return
    if (
      !call &&
      (['pi', 'e', 'tau', 'phi', 'π', 'Infinity'].includes(name) ||
        (name === 'x' && ['surface', 'function'].includes(n.kind)) ||
        (name === 'y' && (n.kind === 'surface' || implicit)))
    )
      return
    if (
      name in Object.prototype ||
      builtins.has(name) ||
      !/^\p{L}[\p{L}0-9_]*$/u.test(name)
    )
      throw Error('Invalid input name: ' + name)
    if (inputs.has(name) && inputs.get(name).call !== call)
      throw Error('Use ' + name + ' as either a number or a function')
    inputs.set(name, { name, call })
  })
  return { tree, label, implicit, inputs: [...inputs.values()] }
}
export const pinPalette = [
  '#65ddba',
  '#92a9ff',
  '#efb976',
  '#e197d8',
  '#80d3fb',
  '#bf9cff',
  '#f19389',
]
export const isPlot = (n) => ['function', 'surface'].includes(n.kind)
export const equations = (n) =>
  n.text
    .split(/\n|;/)
    .map((t) => t.trim())
    .filter(Boolean)
export const seriesColor = (n, i) =>
  n.seriesColors?.[i] || (i ? pinPalette[i % pinPalette.length] : n.color)
const parsed = new Map()
function parsedLine(n, text) {
  const key = n.kind + '|' + text
  if (!parsed.has(key)) {
    const result = analyzeLine({
      ...n,
      text,
      ...(n.kind === 'variable' ? { formula: text } : {}),
    })
    if (result) result.program = result.tree.compile()
    if (parsed.size > 256) parsed.clear()
    parsed.set(key, result)
  }
  return parsed.get(key)
}
export function analyze(n) {
  if (n.kind === 'boolean' || Object.hasOwn(deviceFields, n.kind)) {
    const keys =
      n.kind === 'boolean' ? ['A', 'B'] : Object.keys(deviceFields[n.kind])
    return {
      inputs: keys.map((name) => ({ name, optional: true, call: false })),
    }
  }
  if (n.kind === 'custom')
    return {
      inputs: ports(n, 'inlet').map((p) => ({
        name: p.title,
        optional: true,
        call: false,
        portId: p.id,
      })),
    }
  if (['condition', 'transform', 'outlet', 'wait'].includes(n.kind)) {
    const names =
      n.kind === 'condition'
        ? ['A', 'B', 'Then', 'Else']
        : n.kind === 'wait'
          ? ['value', 'seconds']
          : ['value']
    return {
      inputs: names.map((name) => ({
        name,
        label:
          n.kind === 'wait' && name === 'seconds' ? 'Delay (s)' : undefined,
        optional: n.kind !== 'outlet',
        call: false,
      })),
    }
  }
  if (n.kind === 'operation' || n.kind === 'oscillator') {
    const names = n.kind === 'operation' ? ['A', 'B'] : ['speed']
    return {
      inputs: names.map((name) => ({ name, optional: true, call: false })),
    }
  }
  const source = expression(n)
  if (source == null || (n.kind === 'variable' && !source)) {
    const names = Array.from(
      new Set(
        Array.from(n.text.matchAll(/\{\{([a-zA-Z]\w*)\}\}/g), (m) => m[1]),
      ),
    )
    if (n.kind === 'drawing') names.push('scale')
    return names.length
      ? {
          template: true,
          inputs: names.map((name) => ({
            name,
            call: false,
            optional: n.kind === 'drawing',
          })),
        }
      : null
  }
  const lines = isPlot(n) ? equations(n) : [source]
  if (!lines.length) throw Error('Enter an expression')
  const series = lines.map((s) => parsedLine(n, s))
  const inputs = new Map()
  for (const info of series)
    for (const slot of info.inputs) {
      if (inputs.has(slot.name) && inputs.get(slot.name).call !== slot.call)
        throw Error(
          'Choose a different name for ' + slot.name + ' in one equation',
        )
      inputs.set(slot.name, slot)
    }
  return { ...series[0], series, inputs: [...inputs.values()] }
}
export function compatible(source, slot) {
  return (
    !Object.hasOwn(deviceFields, source.kind) && (!slot.call || isPlot(source))
  )
}
function indexGraph(b) {
  const nodes = new Map(b.nodes.map((n) => [n.id, n]))
  const incoming = new Map()
  for (const edge of b.edges) {
    if (!incoming.has(edge[1])) incoming.set(edge[1], [])
    incoming.get(edge[1]).push(edge)
  }
  return { nodes, incoming }
}
export function slotsFor(b, n, info, index) {
  try {
    info ??= analyze(n)
  } catch {
    return []
  }
  const edges = index ? index.incoming.get(n.id) || [] : b.edges
  const lookup = (id) =>
    index ? index.nodes.get(id) : b.nodes.find((x) => x.id === id)
  return (info?.inputs || []).map((slot, i) => {
    const edge = edges.find((e) => {
      if (e[1] !== n.id) return false
      const m = lookup(e[0])
      return m && compatible(m, slot) && (e[2] ?? outputName(m)) === slot.name
    })
    const source = edge && lookup(edge[0])
    return {
      ...slot,
      edge,
      source,
      color: Object.hasOwn(n.pinColors || {}, slot.name)
        ? n.pinColors[slot.name]
        : pinPalette[i % pinPalette.length],
    }
  })
}
export function pinBindings(b) {
  const index = indexGraph(b)
  for (const n of b.nodes) {
    const slots = slotsFor(b, n, undefined, index)
    if (!slots.length) continue
    // Leave a causal fallback if a delay cable is removed from a Wait set to zero.
    if (
      n.kind === 'wait' &&
      n.seconds === 0 &&
      slots.some((s) => s.name === 'seconds' && s.source)
    )
      n.seconds = minWiredDelay
    n.pinColors ??= {}
    if (n.kind === 'custom') Object.setPrototypeOf(n.pinColors, null)
    const used = new Set(slots.map((s) => n.pinColors[s.name]).filter(Boolean))
    for (const s of slots) {
      if (s.edge) s.edge[2] = s.name
      if (!n.pinColors[s.name]) {
        const color = pinPalette.find((c) => !used.has(c)) || s.color
        n.pinColors[s.name] = color
        used.add(color)
      }
    }
  }
}
export function prune(b, n) {
  let info
  try {
    info = analyze(n)
  } catch {
    return
  }
  const valid = slotsFor(b, n, info).map((s) => s.edge)
  b.edges = b.edges.filter((e) => e[1] !== n.id || !e[2] || valid.includes(e))
}
export const metrics = {
  physics: {
    angle: 'Angle (rad)',
    degrees: 'Angle (°)',
    position: 'Horizontal position (m)',
    velocity: 'Angular velocity (rad/s)',
    period: 'Period (s)',
    length: 'Length (m)',
  },
  table: { cell: 'Cell', sum: 'Sum', mean: 'Mean', rows: 'Row count' },
  chart: { sum: 'Sum', mean: 'Mean', rows: 'Row count' },
  drawing: { strokes: 'Stroke count', points: 'Point count' },
  kanban: { tasks: 'Task count', done: 'Completed tasks' },
  timeline: { duration: 'Total duration', rows: 'Task count' },
  circuit: { parts: 'Component count' },
}
const textMetrics = {
  number: 'First number',
  words: 'Words',
  characters: 'Characters',
}
for (let k of ['equation', 'note', 'block', 'decision'])
  metrics[k] = textMetrics
function measure(n, r) {
  let s = r.text,
    rows = s.split('\n')
  switch (n.kind) {
    case 'code':
    case 'variable':
      return n.value
    case 'drawing':
      return n.metric === 'points'
        ? (n.paths || []).flat().length
        : (n.paths || []).length
    case 'kanban':
      return rows.filter((x) =>
        n.metric === 'done' ? x.startsWith('Done|') : x.includes('|'),
      ).length
    case 'timeline':
      return n.metric === 'rows'
        ? rows.length
        : Math.max(
            0,
            ...rows
              .map((x) => x.split(','))
              .map((l) => (+l[1] || 0) + (+l[2] || 0)),
          )
    case 'circuit':
      return s.split(',').filter(Boolean).length
    case 'table':
    case 'chart': {
      const data = sheet(s)
      if (n.metric === 'rows') return data.length
      if (n.kind === 'table' && (!n.metric || n.metric === 'cell')) {
        const [, col, row] = /^([A-Z])(\d+)$/i.exec(n.cell || 'B2') || []
        return col
          ? Number(data[+row - 1]?.[col.toUpperCase().charCodeAt(0) - 65])
          : NaN
      }
      const nums = (
        n.kind === 'chart' ? data.map((l) => l[1]) : data.flat()
      ).filter((x) => x !== '' && Number.isFinite(+x))
      return (
        nums.reduce((sum, x) => sum + Number(x), 0) /
        (n.metric === 'mean' ? nums.length : 1)
      )
    }
    default:
      return n.metric === 'characters'
        ? s.length
        : n.metric === 'words'
          ? s.trim().split(/\s+/).filter(Boolean).length
          : Number(s.match(/[-+]?(?:\d+\.?\d*|\.\d+)/)?.[0] ?? NaN)
  }
}
function pendulum(n, r, t) {
  const length = r.length
  if (!Number.isFinite(length) || length <= 0) {
    r.val = NaN
    r.angle = 0
    return
  }
  const frequency = Math.sqrt((n.gravity || 9.81) / length),
    phase = frequency * t,
    amp = ((n.amplitude ?? 18) * Math.PI) / 180
  r.angle = amp * Math.cos(phase)
  r.val = {
    angle: r.angle,
    degrees: (r.angle * 180) / Math.PI,
    position: length * Math.sin(r.angle),
    velocity: -amp * frequency * Math.sin(phase),
    period: (2 * Math.PI) / frequency,
    length,
  }[n.metric || 'angle']
}
export function instantCycle(board, from, to, ignored = [], zeroWait) {
  const pending = [from],
    visited = new Set()
  const nodes = new Map(board.nodes.map((n) => [n.id, n]))
  const isDelayed = (id) => {
    const node = nodes.get(id)
    return (
      id !== zeroWait &&
      (hasDelay(node) ||
        (node?.kind === 'wait' &&
          board.edges.some(
            (edge) =>
              edge[1] === id &&
              edge[2] === 'seconds' &&
              !ignored.includes(edge),
          )))
    )
  }
  if (isDelayed(to)) return false
  while (pending.length) {
    const id = pending.pop()
    if (id === to) return true
    if (visited.has(id) || isDelayed(id)) continue
    visited.add(id)
    for (const edge of board.edges)
      if (edge[2] && edge[1] === id && !ignored.includes(edge))
        pending.push(edge[0])
  }
  return false
}

const schedules = new WeakMap()
export function stepModels(models, time, force = false) {
  const schedule = schedules.get(models)
  for (const r of !force && schedule ? schedule.live : models.values()) {
    if (!r.update || (!force && !r.dynamic)) continue
    try {
      r.update(time)
      r.error = undefined
    } catch (e) {
      r.error = e.message
      r.val = NaN
    }
  }
  for (const r of schedule?.capture ?? models.values()) r.capture?.(time)
}

export function compile(
  b,
  time = 0,
  clock = new Map(),
  scopeKey = '',
  defer = false,
) {
  const memo = new Map()
  const index = indexGraph(b)
  function visit(n, seen = []) {
    if (seen.includes(n.id))
      throw Error('Feedback needs a Wait with a positive delay')
    if (memo.has(n.id)) return memo.get(n.id)
    const deps = (index.incoming.get(n.id) || [])
      .map((e) => index.nodes.get(e[0]))
      .filter(Boolean)
    const scope = n.kind === 'custom' ? Object.create(null) : {},
      r = {
        val: n.value,
        deps,
        scope,
        slots: [],
        text: n.text,
        dynamic: ['physics', 'oscillator', 'wait'].includes(n.kind),
      }
    try {
      const info = analyze(n)
      const next = [...seen, n.id]
      if (info) r.slots = slotsFor(b, n, info, index)
      if (info?.series) {
        const options = {
          parenthesis: 'auto',
          implicit: 'hide',
          handler: (t) => {
            if (!t.isSymbolNode) return
            const slot = r.slots.find((s) => s.name === t.name)
            if (!slot || slot.call) return
            const label =
              t.name.length === 1
                ? t.name
                : '\\mathrm{' + t.name.replaceAll('_', '\\_') + '}'
            return '\\textcolor{' + slot.color + '}{' + label + '}'
          },
        }
        r.series = info.series.map((line, i) => {
          const fn = (x, y = 0) => {
            if (isPlot(n)) scope.x = x
            if (n.kind === 'surface' || line.implicit) scope.y = y
            const value = line.program.evaluate(scope)
            return typeof value === 'boolean' ? Number(value) : value
          }
          return {
            fn,
            label: line.label,
            implicit: line.implicit,
            color: seriesColor(n, i),
            tex: line.implicit
              ? line.tree.args.map((t) => t.content.toTex(options)).join(' = ')
              : line.tree.toTex(options),
          }
        })
        r.selected = Math.max(
          0,
          Math.min(Math.floor(n.outputIndex) || 0, r.series.length - 1),
        )
        Object.assign(r, r.series[r.selected])
      }
      const missing = r.slots.filter((s) => !s.source && !s.optional)
      if (missing.length)
        throw Error(
          'Connect ' +
            missing.map((s) => s.name + (s.call ? '(x)' : '')).join(', ') +
            ' to see the result',
        )
      const stateKey = scopeKey + n.id
      const delayPort =
        n.kind === 'wait'
          ? r.slots.find((s) => s.name === 'seconds' && s.source)
          : null
      if (hasDelay(n) || delayPort) {
        const valuePort = r.slots.find((s) => s.name === 'value')
        const sample = (slot, fallback, error) => {
          if (!slot?.source) return fallback
          const source = memo.get(slot.source.id)
          const result =
            slot.source.kind === 'custom'
              ? source?.outputs?.get(outputFor(slot.source, slot.edge[6])?.id)
              : source
          if (!Number.isFinite(result?.val) || result?.error)
            throw Error(result?.error || error)
          return result.val
        }
        r.update = (t) => readWait(n, r, t, clock, stateKey, Boolean(delayPort))
        r.capture = (t) => {
          try {
            const seconds = delayPort
              ? Math.min(
                  maxWaitSeconds,
                  Math.max(
                    minWiredDelay,
                    sample(delayPort, n.seconds, 'Wait needs a numeric delay'),
                  ),
                )
              : n.seconds
            r.delaySeconds = seconds
            recordWait(
              r,
              t,
              clock,
              stateKey,
              sample(valuePort, n.value, 'Wait needs a numeric input'),
              seconds,
            )
            r.inputError = null
          } catch (err) {
            r.inputError = err.message
          }
        }
        memo.set(n.id, r)
        return r
      }
      for (let s of r.slots) {
        if (
          !s.source ||
          (n.kind === 'condition' &&
            s.name === 'B' &&
            ['truthy', 'falsy'].includes(n.test))
        )
          continue
        const out = visit(s.source, next)
        if (s.source.kind === 'custom') {
          const id = outputFor(s.source, s.edge[6])?.id
          s.outputId = id
          if (!id) throw Error('Choose a block output')
        }
        if (out.error && !out.update && n.kind !== 'condition')
          throw Error(s.source.title + ': ' + out.error)
        if (out.implicit)
          throw Error('Choose an explicit output equation on ' + s.source.title)
        if (s.call && !out.fn) throw Error('Choose a function')
        s.out = out
        r.dynamic ||= out.dynamic
      }
      const table =
        ['chart', 'timeline'].includes(n.kind) &&
        deps.find(
          (d) =>
            d.kind === 'table' &&
            b.edges.some((e) => e[0] === d.id && e[1] === n.id && !e[2]),
        )
      if (table) {
        r.table = visit(table, next)
        r.dynamic ||= r.table.dynamic
      }
      let inner, innerNodes
      if (n.kind === 'custom') {
        if (!n.graph) throw Error('Build this block first')
        innerNodes = new Map(n.graph.nodes.map((child) => [child.id, child]))
        inner = compile(n.graph, time, clock, stateKey + '/', true)
        r.dynamic ||= [...inner.values()].some((m) => m.dynamic)
        r.outputs = new Map()
        r.tones = n.graph.nodes
          .filter((child) => child.kind === 'tone')
          .map((tone) => ({
            tone,
            model: inner.get(tone.id),
            id: stateKey + '/' + tone.id,
          }))
      }
      r.update = (t) => {
        if (n.kind === 'inlet') {
          r.val = r.inputValue ?? n.value
          return
        }
        let branch
        for (const s of r.slots) {
          if (n.kind === 'condition' && s.name === 'Then') {
            branch = comparisons[n.test][1](
              Number(scope.A ?? n.A),
              Number(scope.B ?? n.B),
            )
              ? 'Then'
              : 'Else'
            r.branch = branch
          }
          if (branch && s.name !== branch) continue
          if (!s.out) continue
          const result = s.outputId ? s.out.outputs?.get(s.outputId) : s.out
          if (!result || result.error)
            throw Error(
              s.source.title + ' · ' + (result?.error || 'Output unavailable'),
            )
          scope[s.name] = s.call ? result.fn : result.val
          if (!s.call && !Number.isFinite(result.val))
            throw Error('No numeric output from ' + s.source.title)
        }
        if (n.kind === 'custom') {
          for (const [id, m] of inner) {
            const port = innerNodes.get(id)
            if (port.kind === 'inlet')
              m.inputValue = scope[port.title] ?? port.value
          }
          stepModels(inner, t, true)
          for (const [id, m] of inner)
            if (innerNodes.get(id).kind === 'outlet') r.outputs.set(id, m)
          r.val = r.outputs.get(outputFor(n)?.id)?.val
        } else if (n.kind === 'outlet') r.val = scope.value
        else if (n.kind === 'condition') {
          const value = scope[branch] ?? n[branch]
          const slot = r.slots.find((s) => s.name === branch)
          const output = slot?.outputId
            ? slot.out?.outputs?.get(slot.outputId)
            : slot?.out
          r.boolean = typeof value === 'boolean' || !!output?.boolean
          r.val = Number(value)
        } else if (n.kind === 'transform') {
          r.val = transforms[n.fnName][1](scope.value ?? n.value)
          if (!Number.isFinite(r.val)) throw Error('No finite real result')
        } else if (n.kind === 'boolean' || n.kind === 'bool') {
          r.boolean = true
          r.val =
            n.kind === 'bool'
              ? Number(Boolean(n.value))
              : logicValue(n.gate, scope.A ?? n.A, scope.B ?? n.B)
        } else if (Object.hasOwn(deviceFields, n.kind))
          r.device = deviceValues(n, scope)
        else if (n.kind === 'wait') {
          if (
            !Number.isFinite(n.seconds) ||
            n.seconds < 0 ||
            n.seconds > maxWaitSeconds
          )
            throw Error(
              'Set a delay between 0 and ' + maxWaitSeconds + ' seconds',
            )
          clock.delete(stateKey)
          r.val = scope.value ?? n.value
        } else if (n.kind === 'oscillator')
          oscillate(n, r, t, clock, scopeKey + n.id)
        else if (n.kind === 'operation') calculate(n, r)
        else if (r.series) {
          r.val = r.implicit ? NaN : r.fn(n.sampleX ?? 0, n.sampleY ?? 0)
          if (n.kind === 'physics') {
            r.length = r.val
            pendulum(n, r, t)
            if (!Number.isFinite(r.val))
              throw Error('Pendulum length must be positive')
          }
        } else {
          r.text = r.table
            ? r.table.text
            : n.text.replace(/\{\{([a-zA-Z]\w*)\}\}/g, (_, key) =>
                String(+Number(scope[key]).toPrecision(10)),
              )
          r.val = measure(n, r)
        }
      }
    } catch (e) {
      r.val = NaN
      r.error = e.message
    }
    memo.set(n.id, r)
    return r
  }
  for (const n of b.nodes) visit(n)
  const ordered = [...memo.values()]
  schedules.set(memo, {
    live: ordered.filter((r) => r.dynamic),
    capture: ordered.filter((r) => r.capture),
  })
  if (!defer) stepModels(memo, time, true)
  return memo
}
// Cell evaluation uses the same restricted arithmetic as a graph.
export function sheet(text) {
  const cells = text.split('\n').map((line) => line.split(',')),
    cache = new Map(),
    pending = new Set()
  function cell(row, col) {
    const key = row + ':' + col,
      raw = cells[row]?.[col] ?? ''
    if (!raw.startsWith('=')) return raw
    if (cache.has(key)) return cache.get(key)
    if (pending.has(key)) throw Error('Circular cell')
    pending.add(key)
    function number(i, j) {
      const v = Number(cell(i, j))
      if (!Number.isFinite(v)) throw Error('Non-numeric cell')
      return v
    }
    try {
      let expression = raw
        .slice(1)
        .replace(
          /(SUM|AVG|MIN|MAX)\(([A-Z])(\d+):([A-Z])(\d+)\)/gi,
          (_, op, a, r, b, t) => {
            const values = []
            if (+t - r > 10000) throw Error('Range too large')
            for (let i = +r; i <= +t; i++)
              for (
                let j = a.toUpperCase().charCodeAt(0);
                j <= b.toUpperCase().charCodeAt(0);
                j++
              )
                values.push(number(i - 1, j - 65))
            if (!values.length) throw Error('Empty range')
            const sum = values.reduce((a, b) => a + b, 0)
            return (
              '(' +
              {
                SUM: sum,
                AVG: sum / values.length,
                MIN: Math.min(...values),
                MAX: Math.max(...values),
              }[op.toUpperCase()] +
              ')'
            )
          },
        )
        .replace(
          /\b([A-Z])(\d+)\b/gi,
          (_, a, r) =>
            '(' + number(+r - 1, a.toUpperCase().charCodeAt(0) - 65) + ')',
        )
      if (!/^[0-9eE+.^*/%() -]+$/.test(expression))
        throw Error('Invalid formula')
      let n = node('function', 0, 0, 'Cell', expression),
        v = compile({ nodes: [n], edges: [] }).get(n.id).val
      if (!Number.isFinite(v)) throw Error('Invalid result')
      cache.set(key, String(+v.toPrecision(12)))
    } catch {
      cache.set(key, '#ERR')
    } finally {
      pending.delete(key)
    }
    return cache.get(key)
  }
  return cells.map((row, i) => row.map((_, j) => cell(i, j)))
}
