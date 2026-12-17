export const comparisons = {
  truthy: ['A is True', (a) => a !== 0],
  falsy: ['A is False', (a) => a === 0],
  gt: ['> Greater than', (a, b) => a > b],
  gte: ['≥ At least', (a, b) => a >= b],
  lt: ['< Less than', (a, b) => a < b],
  lte: ['≤ At most', (a, b) => a <= b],
  eq: ['= Equal', (a, b) => a === b],
  ne: ['≠ Different', (a, b) => a !== b],
}
export const transforms = {
  sin: ['Sine', Math.sin],
  cos: ['Cosine', Math.cos],
  tan: ['Tangent', Math.tan],
  abs: ['Absolute', Math.abs],
  sqrt: ['Square root', Math.sqrt],
  square: ['Square', (x) => x * x],
  negate: ['Negate', (x) => -x],
  round: ['Round', Math.round],
  floor: ['Floor', Math.floor],
  ceil: ['Ceiling', Math.ceil],
  log: ['Natural log', Math.log],
  exp: ['Exponential', Math.exp],
}
export const builderKinds = [
  'inlet',
  'outlet',
  'operation',
  'condition',
  'boolean',
  'bool',
  'wait',
  'transform',
  'variable',
  'function',
  'oscillator',
  'physics',
  'tone',
]
export function ports(n, kind) {
  return n.graph?.nodes.filter((p) => p.kind === kind) || []
}
export function outputFor(n, id) {
  const outputs = ports(n, 'outlet')
  return id ? outputs.find((p) => p.id === id) : outputs[0]
}
export function validateBlock(graph) {
  if (!graph.title.trim()) throw Error('Name your block')
  for (const kind of ['inlet', 'outlet']) {
    const names = new Set()
    for (const p of graph.nodes.filter((p) => p.kind === kind)) {
      p.title = p.title.trim()
      if (!p.title || names.has(p.title))
        throw Error(
          'Use distinct, nonempty names for each ' +
            (kind === 'inlet' ? 'input' : 'output'),
        )
      names.add(p.title)
      if (
        kind === 'outlet' &&
        !graph.edges.some((e) => e[1] === p.id && e[2] === 'value')
      )
        throw Error('Connect an input to ' + p.title)
    }
    if (
      !names.size &&
      kind === 'outlet' &&
      !graph.nodes.some((n) => n.kind === 'tone')
    )
      throw Error('Add an Output or a Tone before saving')
  }
}
// External input names can change. Keep each wire attached to its original placeholder.
export function replaceGraph(board, n, graph) {
  const before = ports(n, 'inlet')
  const names = new Map(
    graph.nodes.filter((p) => p.kind === 'inlet').map((p) => [p.id, p.title]),
  )
  const colors = Object.create(null)
  board.edges = board.edges.filter((e) => {
    if (
      e[0] === n.id &&
      e[6] &&
      !graph.nodes.some((p) => p.kind === 'outlet' && p.id === e[6])
    )
      return false
    if (e[1] !== n.id || !e[2]) return true
    const old = before.find((p) => p.title === e[2])
    if (!names.has(old?.id)) return false
    e[2] = names.get(old.id)
    return true
  })
  for (const p of before)
    if (names.has(p.id) && n.pinColors?.[p.title])
      colors[names.get(p.id)] = n.pinColors[p.title]
  n.pinColors = colors
  n.graph = graph
  n.title = graph.title
  n.h = Math.max(
    n.h,
    104 +
      39 * Math.max(names.size, ports(n, 'outlet').length) +
      (graph.nodes.some((p) => p.kind === 'tone') ? 42 : 0),
  )
}
