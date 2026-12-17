// All operations accept either a connected value or a local constant on each side.
export const operations = {
  multiply: ['×', 'Multiply', (a, b) => a * b],
  add: ['+', 'Add', (a, b) => a + b],
  subtract: ['−', 'Subtract', (a, b) => a - b],
  divide: ['÷', 'Divide', (a, b) => a / b],
  power: ['^', 'Power', (a, b) => a ** b],
  remainder: ['%', 'Remainder', (a, b) => a % b],
  min: ['↓', 'Minimum', Math.min],
  max: ['↑', 'Maximum', Math.max],
}
export function calculate(n, r) {
  const a = r.scope.A ?? n.A ?? 0,
    b = r.scope.B ?? n.B ?? 1
  if (!Object.hasOwn(operations, n.op)) throw Error('Choose an operation')
  if ((n.op === 'divide' || n.op === 'remainder') && b === 0)
    throw Error('Division by zero')
  r.val = operations[n.op][2](a, b)
  if (!Number.isFinite(r.val)) throw Error('No finite real result')
}

// Phase is measured in crossings, so both modes have the same period.
// Retain phase across recompilation when a slider changes the speed.
export function oscillate(n, r, t, clock, key = n.id) {
  const span = n.max - n.min,
    rate = r.scope.speed ?? n.rate
  if (!Number.isFinite(span) || span <= 0)
    throw Error('Maximum must exceed minimum')
  if (!Number.isFinite(rate) || rate < 0)
    throw Error('Speed must be nonnegative')
  const previous = clock.get(key)
  const phase =
    ((previous?.phase ?? 0) + ((t - (previous?.t ?? 0)) * rate) / span) % 2
  clock.set(key, { phase, t })
  r.position =
    n.motion === 'pendulum'
      ? (1 - Math.cos(Math.PI * phase)) / 2
      : 1 - Math.abs(phase - 1)
  r.val = n.min + span * r.position
  if (Math.abs(r.val) < span * 1e-14) r.val = 0
}

export const minWiredDelay = 0.001
export const maxWaitSeconds = 300

export function hasDelay(node) {
  return (
    node?.kind === 'wait' && node.seconds > 0 && node.seconds <= maxWaitSeconds
  )
}

// Publish the old signal before reading the new one. This breaks feedback loops.
export function readWait(n, r, time, clock, key, wired) {
  let state = clock.get(key)
  if (
    !state ||
    state.seconds !== n.seconds ||
    state.wired !== wired ||
    time < state.time
  ) {
    state = { seconds: n.seconds, wired, time, value: 0, pending: [], first: 0 }
    clock.set(key, state)
  }
  state.time = time
  while (
    state.first < state.pending.length &&
    state.pending[state.first].due <= time + 1e-9
  ) {
    state.value = state.pending[state.first++].value
  }
  if (state.first > 256 && state.first * 2 >= state.pending.length) {
    state.pending = state.pending.slice(state.first)
    state.first = 0
  }
  r.waiting = state.first < state.pending.length
  r.val = state.value
}
export function recordWait(r, time, clock, key, value, seconds) {
  const state = clock.get(key)
  const { pending, first } = state
  const last = pending.length > first ? pending.at(-1) : null
  // A shorter delay cannot make a new transition overtake an older one.
  if (last?.time === time && last.value !== value) pending.pop()
  const previous = pending.length > first ? pending.at(-1) : null
  if ((previous?.value ?? state.value) !== value) {
    pending.push({
      time,
      value,
      due: Math.max(time + seconds, previous?.due ?? time),
    })
  }
  r.waiting = state.first < state.pending.length
}
