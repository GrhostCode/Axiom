import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { node, board, compile } from './src/model.js'
const tmp = fs.mkdtempSync('/tmp/axiom-devices-')
const saved = () =>
  JSON.parse(fs.readFileSync(tmp + '/workspace.json')).boards[0]
const variable = node('variable', 0, 100, 'Drive', 'x', {
  min: 0,
  max: 100,
  value: 10,
  step: 1,
})
const gate = node('boolean', 350, 0, 'Logic', '', { gate: 'not' })
const led = node('led', 730, 0)
const tone = node('tone', 730, 350)
const pitch = node('function', 350, 340, 'Pitch curve', '200 + 10 * drive')
const b = board('Devices', 'Math', [variable, gate, led, tone, pitch])
b.edges = [
  [variable.id, gate.id, 'A'],
  [variable.id, led.id, 'R'],
  [gate.id, tone.id, 'play'],
  [variable.id, tone.id, 'detune'],
  [variable.id, pitch.id, 'drive'],
  [pitch.id, tone.id, 'pitch'],
]
fs.writeFileSync(
  tmp + '/workspace.json',
  JSON.stringify({ boards: [b], folders: [] }),
)
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, AXIOM_PORT: '43930', AXIOM_VAULT: tmp },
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
  await p.addInitScript(() => {
    window.voiceEvents = []
    window.pitchValues = []
    const frequency = new WeakSet()
    const target = AudioParam.prototype.setTargetAtTime
    AudioParam.prototype.setTargetAtTime = function (value, ...args) {
      if (frequency.has(this)) window.pitchValues.push(value)
      return target.call(this, value, ...args)
    }
    const start = OscillatorNode.prototype.start,
      stop = OscillatorNode.prototype.stop
    OscillatorNode.prototype.start = function (...args) {
      window.voiceEvents.push('start')
      frequency.add(this.frequency)
      return start.apply(this, args)
    }
    OscillatorNode.prototype.stop = function (...args) {
      window.voiceEvents.push('stop')
      return stop.apply(this, args)
    }
  })
  await p.goto('http://127.0.0.1:43930/')
  const { gates, logicValue } = await import('./src/devices.js')
  assert.equal(new Set(Object.values(gates).map((x) => x[1])).size, 16)
  assert.deepEqual(
    [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ].map((args) => logicValue('implies', ...args)),
    [1, 1, 0, 1],
  )
  assert.deepEqual(
    [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ].map((args) => logicValue('xor', ...args)),
    [0, 1, 1, 0],
  )
  const plot = node('function', 0, 0, 'Logic', 'not (x > 1) and true')
  const logic = compile({ nodes: [plot], edges: [] }).get(plot.id)
  assert.equal(logic.fn(0), 1)
  assert.equal(logic.fn(2), 0)
  const wait = () => p.waitForTimeout(500)
  const status = () => p.locator('.tone .deviceStatus').textContent()
  const events = () => p.evaluate(() => window.voiceEvents)
  const click = (name) => p.locator('.tone [data-act=' + name + ']').click()
  await wait()
  assert.match(
    await p.locator('.led .deviceStatus').textContent(),
    /RGB 10 \/ 65 \/ 28/,
  )
  assert.deepEqual(await events(), [])
  await click('tone-enable')
  await wait()
  assert.equal(await status(), 'Silent')
  await p.locator('.boolean [data-logic=gate]').selectOption('a')
  await wait()
  assert.equal(await status(), 'Playing')
  assert.deepEqual(await events(), ['start'])
  assert.equal(await p.evaluate(() => window.pitchValues.at(-1)), 300)
  await p.locator('.variable input[type=range]').press('ArrowRight')
  await wait()
  assert.equal(await p.evaluate(() => window.pitchValues.at(-1)), 310)
  assert.match(await p.locator('.led .deviceStatus').textContent(), /RGB 11/)

  await click('tone-mute')
  await wait()
  assert.equal(await status(), 'Muted')
  assert.deepEqual(await events(), ['start', 'stop'])
  assert.equal(saved().nodes.find((n) => n.kind === 'tone').muted, true)
  await click('tone-mute')
  await wait()
  await p.locator('.boolean [data-logic=gate]').selectOption('zero')
  await wait()
  assert.equal(await status(), 'Silent')
  assert.deepEqual(await events(), ['start', 'stop', 'start', 'stop'])
  await p.click('header [data-act=add]')
  await p.click('dialog [data-act="insert:bool"]')
  await p.locator('.bool [data-act=toggle-bool]').click()
  assert.equal(
    await p.locator('.bool [data-act=toggle-bool]').textContent(),
    'True',
  )
  const toggle = p.locator('article.bool')
  const toggleId = await toggle.getAttribute('data-id')
  await p.locator('.boolean [data-slot=A]').click()
  await p.locator('dialog [data-source="' + toggleId + '"]').click()
  await p.locator('.boolean [data-truth=B]').selectOption('true')
  await p.locator('.boolean [data-logic=gate]').selectOption('and')
  assert.match(await p.locator('.boolean .signalValue').textContent(), /True/)
  assert.equal(await status(), 'Playing')

  await p.click('header [data-act=add]')
  await p.click('dialog [data-act="insert:condition"]')
  await p.locator('.condition [data-slot=A]').click()
  await p.locator('dialog [data-source="' + toggleId + '"]').click()
  await p.locator('.condition [data-logic=test]').selectOption('truthy')
  await p.locator('.condition [data-truth=Then]').selectOption('false')
  assert.match(
    await p.locator('.condition .signalValue').textContent(),
    /Then · False/,
  )
  await p.locator('.condition [data-truth=Then]').selectOption('number')
  await p.locator('.condition [data-operand=Then]').fill('75')
  assert.match(
    await p.locator('.condition .signalValue').textContent(),
    /Then · 75/,
  )
  await wait()
  const persisted = saved()
  const conditional = persisted.nodes.find((n) => n.kind === 'condition')
  assert.equal(conditional.Then, 75)
  assert.equal(conditional.Else, false)
  persisted.nodes.find((n) => n.kind === 'bool').value = 0
  assert.equal(compile(persisted).get(conditional.id).val, 0)
  assert.deepEqual(errors, [])
  console.log('Devices PASS')
} finally {
  await browser?.close()
  server.kill()
}
