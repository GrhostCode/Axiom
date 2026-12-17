import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { node, board, compile } from './src/model.js'
const tmp = fs.mkdtempSync('/tmp/axiom-blocks-')
const saved = () =>
  JSON.parse(fs.readFileSync(tmp + '/workspace.json')).boards[0]
let b = board('Input test', 'Math', [
  node('variable', -620, 0, 'Drive', 'x'),
  node('function', 350, 0, 'Plot', 'a*x+b'),
])
const delay = node('wait', 0, 130, 'Wait', '', { seconds: 0.3 })
const add = node('operation', 450, 290, 'Add', '', { op: 'add', B: 1 })
const negate = node('operation', 400, 510, 'Negate', '', {
  op: 'multiply',
  B: -1,
})
const sound = node('tone', 450, -155, 'Tone')
const audio = board('Sound loop', 'Math', [delay, add, negate, sound])
audio.edges = [
  [delay.id, add.id, 'A'],
  [add.id, negate.id, 'A'],
  [negate.id, delay.id, 'value'],
  [delay.id, sound.id, 'play'],
]
fs.writeFileSync(
  tmp + '/workspace.json',
  JSON.stringify({ boards: [b, audio], folders: [] }),
)
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, AXIOM_PORT: '43929', AXIOM_VAULT: tmp },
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
    window.toneStarts = 0
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      window.toneStarts++
      return start.apply(this, args)
    }
  })
  await p.goto('http://127.0.0.1:43929/')
  const wait = () => p.waitForTimeout(460)
  const click = async (a) =>
    p
      .locator('[data-act="' + a + '"]:visible')
      .first()
      .click()
  const wire = async (from, to) => {
    const pos = async (l) => {
      let rect = await l.boundingBox()
      return [rect.x + rect.width / 2, rect.y + rect.height / 2]
    }
    await p.mouse.move(...(await pos(from)))
    await p.mouse.down()
    await p.mouse.move(...(await pos(to)), { steps: 9 })
    await p.mouse.up()
    await p.waitForTimeout(320)
  }
  const name = async (title) => {
    await p.fill('dialog [name=title]', title)
    await p.click('dialog [type=submit]')
    await wait()
  }
  await wait()
  await click('add')
  await click('insert:custom')
  await p.fill('#blockName', 'Wave gate')
  await click('insert:inlet')
  await name('threshold')
  await click('insert:condition')
  await wait()
  await click('insert:outlet')
  await name('gate')
  const connectTo = async (from, slot) =>
    wire(
      p.locator(from).first(),
      p.locator('.condition [data-slot="' + slot + '"]'),
    )
  await connectTo('.inlet .port', 'A')
  await connectTo('article.inlet:nth-of-type(4) .port', 'B')
  await connectTo('.transform .port', 'Then')
  await wire(
    p.locator('.condition .port'),
    p.locator('.outlet [data-slot]').last(),
  )
  const x = p.locator('.inlet [type=range]').first()
  await x.focus()
  await p.keyboard.press('ArrowRight')
  assert.match(await p.innerText('.condition .signalValue'), /Then/)
  await p.keyboard.press('ArrowLeft')
  assert.match(await p.innerText('.condition .signalValue'), /Else/)
  await p.screenshot({ path: '../../work/builder.png' })
  await p
    .locator('.condition [data-edge="4"][data-end="1"]')
    .click({ button: 'right' })
  await click('insert-operation')
  await p.fill('.operation [data-operand=B]', '3')
  await wait()
  assert.equal(saved().nodes.length, 2)

  await click('save-block')
  await wait()
  assert.equal(saved().nodes.length, 3)
  assert.equal(await p.locator('article.custom [data-output]').count(), 2)
  await wire(
    p.locator('.variable .port'),
    p.locator('article.custom [data-slot=x]'),
  )
  for (const [i, k] of ['a', 'b'].entries())
    await wire(
      p.locator('article.custom [data-output]').nth(i),
      p.locator('.function [data-slot=' + k + ']'),
    )
  await wait()
  await p.screenshot({ path: '../../work/built.png' })
  const check = () => {
    const board = saved()
    const r = compile(board).get(board.nodes[1].id)
    assert.equal(r.error, undefined)
    assert.equal(r.fn(1), Math.sin(1))
    board.nodes[0].value = 2
    assert.equal(compile(board).get(board.nodes[1].id).fn(1), 4 * Math.sin(2))
  }
  check()
  await p.reload()
  await wait()
  await p.locator('article.custom .head').dblclick()
  await wait()
  await p.locator('.inlet .head').first().dblclick()
  await name('Wave input')
  await p.locator('.outlet .head').first().dblclick()
  await name('Sine value')
  await click('save-block')
  await wait()
  check()
  assert.ok(saved().edges.some((e) => e[2] === 'Wave input'))
  await click('add')
  await p.click('[data-act^="reuse:"]')
  await wait()
  assert.equal(await p.locator('article.custom').count(), 2)
  await click('undo')
  await wait()
  assert.equal(await p.locator('article.custom').count(), 1)
  await p.locator('article.custom .head').dblclick()
  await wait()
  await p.fill('#blockName', 'Discard this')
  await click('exit-block')
  await wait()
  assert.equal(await p.innerText('article.custom .head strong'), 'Wave gate')
  check()
  await click('open:' + audio.id)
  await p.keyboard.press('Control+a')
  await p.keyboard.press('Control+c')
  await click('add')
  await click('insert:custom')
  await p.fill('#blockName', 'Pasted sound loop')
  await p.locator('#blockName').blur()
  await p.keyboard.press('Control+a')
  await p.keyboard.press('Delete')
  await p.keyboard.press('Control+v')
  assert.equal(await p.locator('#world article').count(), 4)
  assert.equal(await p.locator('#wires g').count(), 4)
  await click('save-block')
  await wait()
  const instance = p.locator('article.custom')
  assert.equal(await instance.count(), 1)
  const stored = JSON.parse(
    fs.readFileSync(tmp + '/workspace.json'),
  ).boards[1].nodes.find((n) => n.kind === 'custom')
  assert.equal(stored.graph.nodes.length, 4)
  assert.equal(stored.graph.edges.length, 4)
  assert.ok(stored.graph.nodes.some((n) => n.kind === 'tone'))
  await instance.locator('[data-act=tone-enable]').click()
  // Mute the source card so later onsets come from the embedded Tone alone.
  await p.locator('article.tone [data-act=tone-mute]').click()
  const before = await p.evaluate(() => window.toneStarts)
  await p.waitForFunction((n) => window.toneStarts > n, before)
  await instance.locator('[data-act=tone-mute]').click()
  const muted = await p.evaluate(() => window.toneStarts)
  await p.waitForTimeout(850)
  assert.equal(await p.evaluate(() => window.toneStarts), muted)
  assert.deepEqual(errors, [])
  console.log('Blocks PASS')
} finally {
  await p?.screenshot({ path: '../../work/endblocks.png' })
  await browser?.close()
  server.kill()
}
