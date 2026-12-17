import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { node, board, compile, stepModels, instantCycle } from './src/model.js'
const tmp = fs.mkdtempSync('/tmp/axiom-signals-')
const saved = () =>
  JSON.parse(fs.readFileSync(tmp + '/workspace.json')).boards[0]
const osc = node('oscillator', 0, 0, 'Position', '', {
  min: -50,
  max: 50,
  rate: 25,
})
const op = node('operation', 0, 0, 'Multiplier', '', { B: 50 })
const signal = node('function', 0, 0, 'Signal', 'gain*x')
const chain = board('Signal', 'Math', [signal, op, osc])
chain.edges = [
  [osc.id, op.id, 'A'],
  [op.id, signal.id, 'gain'],
]
for (const [time, value] of [
  [0, -50],
  [1, -25],
  [2, 0],
  [4, 50],
  [6, 0],
  [8, -50],
]) {
  const result = compile(chain, time)
  assert.equal(result.get(osc.id).val, value)
  assert.equal(result.get(signal.id).fn(2), 100 * value)
}
const clock = new Map()
const previous = compile(chain, 1, clock).get(osc.id).val
osc.rate = 0
assert.equal(compile(chain, 10, clock).get(osc.id).val, previous)
osc.rate = 25
assert.equal(compile(chain, 11, clock).get(osc.id).val, 0)
osc.motion = 'pendulum'
assert.ok(compile(chain, 1).get(osc.id).val < -35)
const dynamic = compile(chain, 0)
for (const r of dynamic.values()) r.update(4)
assert.equal(dynamic.get(signal.id).fn(1), 2500)
const alone = board('Arithmetic', 'Math', [op])
op.A = 8
op.B = 2
for (const [kind, result] of Object.entries({
  add: 10,
  subtract: 6,
  multiply: 16,
  divide: 4,
  power: 64,
  remainder: 0,
  min: 2,
  max: 8,
})) {
  op.op = kind
  assert.equal(compile(alone).get(op.id).val, result)
}
op.op = 'divide'
op.B = 0
assert.match(compile(alone).get(op.id).error, /zero/)
const delay = node('wait', 0, 0, 'Wait', '', { seconds: 1 })
const trigger = node('variable', 0, 0, 'Trigger', 'trigger')
const delayed = board('Delay', 'Math', [trigger, delay], [[0, 1]])
delayed.edges[0][2] = 'value'
const delayClock = new Map()
for (const [time, input, expected] of [
  [0, 0, 0],
  [0.2, 1, 0],
  [0.4, 0, 0],
  [1.19, 0, 0],
  [1.2, 0, 1],
  [1.4, 0, 0],
]) {
  trigger.value = input
  assert.equal(compile(delayed, time, delayClock).get(delay.id).val, expected)
}
delay.seconds = 0
trigger.value = 7
assert.equal(compile(delayed, 1.5, delayClock).get(delay.id).val, 7)
const invert = node('boolean', 0, 0, 'NOT', '', { gate: 'not' })
delay.seconds = 1
const feedback = board('Feedback', 'Math', [invert, delay])
feedback.edges = [
  [invert.id, delay.id, 'value'],
  [delay.id, invert.id, 'A'],
]
assert.equal(instantCycle(feedback, delay.id, invert.id), false)
assert.equal(instantCycle(feedback, delay.id, invert.id, [], delay.id), true)
for (const nodes of [feedback.nodes, [...feedback.nodes].reverse()]) {
  const feedbackClock = new Map()
  let result = compile({ ...feedback, nodes }, 0, feedbackClock)
  for (const [time, expected] of [
    [0, 1],
    [0.999, 1],
    [1, 0],
    [2, 1],
    [3, 0],
  ]) {
    if (time === 2)
      result = compile({ ...feedback, nodes }, time, feedbackClock)
    else stepModels(result, time)
    assert.equal(result.get(invert.id).val, expected)
    assert.equal(result.get(delay.id).val, 1 - expected)
  }
}
const duration = node('variable', 0, 0, 'Delay', 'seconds', { value: 1 })
feedback.nodes.push(duration)
feedback.edges.push([duration.id, delay.id, 'seconds'])
delay.seconds = 0
const wiredModels = compile(feedback, 0)
duration.value = 2
for (const [time, output] of [
  [0.5, 1],
  [1, 0],
  [2.99, 0],
  [3, 1],
]) {
  stepModels(wiredModels, time, true)
  assert.equal(wiredModels.get(invert.id).val, output)
}
duration.value = 0
stepModels(wiredModels, 5, true)
assert.equal(wiredModels.get(delay.id).delaySeconds, 0.001)
stepModels(wiredModels, 5.001, true)
assert.equal(wiredModels.get(invert.id).val, 1)
let b = board('Oscillation', 'Math', [
  node('physics', 0, 0, 'Pendulum', '2'),
  node('function', 780, 0, 'Signal', 'gain*sin(x)', { vertical: 20 }),
  node('oscillator', 0, 330, 'Position'),
])
b.edges = [[b.nodes[0].id, b.nodes[1].id, 'gain']]
fs.writeFileSync(
  tmp + '/workspace.json',
  JSON.stringify({ boards: [b], folders: [] }),
)
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, AXIOM_PORT: '43927', AXIOM_VAULT: tmp },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser,
  p,
  errors = []
try {
  await once(server.stdout, 'data')
  browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  p.setDefaultTimeout(4500)
  p.on('pageerror', (e) => {
    errors.push(e)
    console.error(e)
  })
  p.on('console', (e) => {
    console.log(e.text().slice(0, 480))
  })
  await p.goto('http://127.0.0.1:43927/')
  const wait = () => p.waitForTimeout(460)

  await wait()
  const point = await p.locator('path.hit').evaluate((el) => {
    const mid = el
      .getPointAtLength(el.getTotalLength() / 2)
      .matrixTransform(el.getScreenCTM())
    return [mid.x, mid.y]
  })
  await p.mouse.click(...point, { button: 'right' })
  await p.click('[data-act=insert-operation]')
  await p.fill('[data-operand=B]', '50')
  await wait()
  assert.equal(saved().nodes.at(-1).B, 50)
  assert.equal(saved().edges.length, 2)
  assert.equal(saved().edges[1][2], 'gain')
  const read = () => p.innerText('.operation .signalValue')
  let before = await read()
  await wait()
  assert.notEqual(await read(), before)
  const [a, output] = await p.evaluate(() =>
    ['.operation .signalValue', '[data-slot=gain] span'].map(
      (s) => document.querySelector(s).textContent,
    ),
  )
  assert.equal(a, output)
  await p.locator('.oscillator .head').dblclick()
  await p.selectOption('[name=motion]', 'pendulum')
  await p.fill('[name=min]', '-50')
  await p.fill('[name=max]', '50')
  await p.fill('[name=rate]', '25')
  assert.match(await p.innerText('.cycleTime'), /4 s per crossing/)
  await p.click('dialog [type=submit]')
  await wait()
  assert.equal(saved().nodes[2].motion, 'pendulum')
  assert.equal(await p.innerText('.ruler span:last-child'), '50')
  await p.screenshot({ path: '../../work/signals.png' })
  await p.fill('[data-operand=rate]', '0')
  await wait()
  const still = await p.innerText('.oscillator .signalValue')
  await wait()
  assert.equal(await p.innerText('.oscillator .signalValue'), still)
  await p.selectOption('[data-operator]', 'divide')
  await p.fill('[data-operand=B]', '0')
  await wait()
  assert.match(await read(), /zero/)
  await p.fill('[data-operand=B]', '3')
  await wait()
  await p.waitForSelector('.function canvas')
  await p.reload()
  await p.waitForSelector('.function canvas')
  assert.equal(await p.inputValue('[data-operand=B]'), '3')
  assert.equal(await p.inputValue('[data-operator]'), 'divide')
  await p.locator('.operation .head').click({ button: 'right' })
  const outputFile = p.waitForEvent('download')
  await p.click('#connectionMenu [data-act=file]')
  assert.match(
    fs.readFileSync(await (await outputFile).path(), 'utf8'),
    /÷ 3 =/,
  )
  await p
    .locator('#wires g .hit')
    .last()
    .evaluate((path) => {
      const pos = path.getPointAtLength(path.getTotalLength() / 2)
      const screen = new DOMPoint(pos.x, pos.y).matrixTransform(
        path.getScreenCTM(),
      )
      path.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          clientX: screen.x,
          clientY: screen.y,
          button: 2,
        }),
      )
    })
  await p.click('#connectionMenu [data-act=insert-wait]')
  await p.fill('.wait [data-operand=seconds]', '0.75')
  await wait()
  const result = saved()
  const inserted = result.nodes.find((n) => n.kind === 'wait')
  assert.equal(inserted.seconds, 0.75)
  assert.ok(result.edges.some((e) => e[1] === inserted.id && e[2] === 'value'))
  assert.ok(result.edges.some((e) => e[0] === inserted.id && e[2] === 'gain'))
  await p.locator('.wait [data-slot=value]').click()
  await p.locator('dialog [data-source="' + result.nodes[1].id + '"]').click()
  await wait()
  assert.ok(
    saved().edges.some(
      (e) => e[0] === result.nodes[1].id && e[1] === inserted.id,
    ),
  )
  await p.fill('.wait [data-operand=seconds]', '0')
  assert.equal(await p.inputValue('.wait [data-operand=seconds]'), '0.75')
  await p.locator('.wait [data-slot=seconds]').click()
  await p.click('dialog [data-act=fresh]')
  const durationCard = p
    .locator('article.variable')
    .filter({ hasText: 'Delay (s)' })
  await durationCard.locator('input[type=range]').press('ArrowRight')
  await wait()
  assert.match(
    await p.locator('.wait [data-slot=seconds]').innerText(),
    /0\.76/,
  )
  const slider = saved().nodes.find((n) => n.title === 'Delay (s)')
  assert.ok(
    saved().edges.some(
      (e) => e[0] === slider.id && e[1] === inserted.id && e[2] === 'seconds',
    ),
  )
  await p.waitForSelector('.function canvas')
  assert.deepEqual(errors, [])
  console.log('Signals PASS')
} finally {
  await p?.screenshot({ path: '../../work/end-signals.png' })
  await browser?.close()
  server.kill()
}
