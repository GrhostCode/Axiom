import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { demo, compile, pinBindings, slotsFor } from './src/model.js'
let b = demo()[0]
pinBindings(b)
b.nodes[0].text = 'anything'
b.nodes[0].title = 'Peak height'
assert.equal(
  compile(b)
    .get(b.nodes[2].id)
    .fn(Math.PI / 4),
  1.5,
)
b.edges.shift()
assert.ok(compile(b).get(b.nodes[2].id).error)
assert.deepEqual(
  slotsFor(b, { kind: 'function', text: 'gain*sin(rate*x)+gain+pi' }).map(
    (s) => s.name,
  ),
  ['gain', 'rate'],
)
let dir = fs.mkdtempSync('/tmp/axiom-input-')
let server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, AXIOM_VAULT: dir, AXIOM_PORT: '43912' },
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
  p.on('pageerror', (e) => {
    errors.push(e)
    console.log(e)
  })
  p.setDefaultTimeout(2700)
  await p.goto('http://127.0.0.1:43912/')
  const wait = () => p.waitForTimeout(360)
  const center = async (sel, rx = 0.5, ry = 0.5) => {
    let r = await p.locator(sel).first().boundingBox()
    return [r.x + rx * r.width, r.y + ry * r.height]
  }
  const middle = (i) =>
    p.locator('g[data-edge="' + i + '"] .hit').evaluate((el) => {
      let pt = el
        .getPointAtLength(el.getTotalLength() / 2)
        .matrixTransform(el.getScreenCTM())
      return [pt.x, pt.y]
    })
  const handle = (i, j) =>
    '.handle[data-edge="' + i + '"][data-end="' + j + '"]'
  const drag = async (from, to, esc = false) => {
    await p.mouse.move(...from)
    await p.mouse.down()
    await p.mouse.move(...to, { steps: 9 })
    if (esc) await p.keyboard.press('Escape')
    await p.mouse.up()
    await wait()
  }
  const count = async (n) =>
    assert.equal(await p.locator('#wires g').count(), n)
  const undo = async () => {
    await p.click('[data-act=undo]')
    await wait()
  }
  // Select the two sources and graph, leaving the other downstream cards out.
  await wait()
  const topLeft = await center('article.variable', 0, 0)
  const graphCorner = await center('article.function', 1, 1)
  await drag(
    [topLeft[0] - 12, topLeft[1] - 12],
    [graphCorner[0] - 6, graphCorner[1] - 5],
  )
  assert.ok(await p.locator('article.selected.function').count())
  assert.ok(await p.locator('article.selected.variable').count())
  await p.keyboard.press('Escape')
  await p.locator('article.variable .head').first().click()
  await p.locator('article.function .head').click({ modifiers: ['Shift'] })
  assert.equal(await p.locator('article.selected').count(), 2)
  await p.keyboard.press('Control+c')
  await p.keyboard.press('Control+v')
  await wait()
  assert.equal(await p.locator('article').count(), 7)
  assert.equal(await p.locator('article.selected').count(), 2)
  await count(5)
  const copiedWire = await p
    .locator('#wires g')
    .last()
    .locator('title')
    .textContent()
  assert.match(copiedWire, /Amplitude → Sine wave/)
  const group = p.locator('article.selected')
  const before = await group.evaluateAll((els) =>
    els.map((el) => parseFloat(el.style.left)),
  )
  const header = await group.first().locator('.head').boundingBox()
  await drag([header.x + 20, header.y + 18], [header.x + 58, header.y + 18])
  const after = await group.evaluateAll((els) =>
    els.map((el) => parseFloat(el.style.left)),
  )
  assert.ok(after[0] > before[0])
  assert.ok(Math.abs(after[0] - before[0] - (after[1] - before[1])) < 0.002)
  await p.keyboard.press('Control+x')
  await count(4)
  assert.equal(await p.locator('article').count(), 5)
  await p.keyboard.press('Control+v')
  await count(5)
  await undo()
  await count(4)
  await p.reload()
  await wait()
  await p.screenshot({ path: '../../work/wired.png' })
  await count(4)
  let m = await middle(0)
  await p.mouse.click(...m)
  assert.equal(
    await p.locator('dialog[open],#connectionMenu:visible').count(),
    0,
  )
  await drag(m, [m[0] + 4, m[1] + 65], true)
  await count(4)
  await drag(m, [m[0] + 4, m[1] + 65])
  await count(3)
  assert.equal(await p.locator('.function [data-slot=a].empty').count(), 1)
  const empty = [360, 118]
  await drag(await center('[data-socket=a]'), empty)
  await p.screenshot({ path: '../../work/wirechoices.png' })
  await p.click('#connectionMenu [data-kind=physics]')
  await count(4)
  assert.equal(await p.locator('.physics').count(), 1)
  assert.match(await p.getAttribute('[data-slot=a]', 'title'), /Pendulum/)
  await undo()
  await count(3)
  assert.equal(await p.locator('.physics').count(), 0)
  await undo()
  await drag(await center(handle(0, 0)), empty)
  await p.keyboard.press('Escape')
  await count(4)
  assert.equal(await p.locator('.ghost').count(), 0)
  await drag(await center('.variable .port'), empty)
  await p.click('#connectionMenu [data-kind=physics]')
  await count(5)
  await p.waitForSelector('.physics canvas')
  await undo()
  await count(4)
  await drag(await center(handle(2, 0)), empty)
  assert.equal(
    await p.locator('#connectionMenu [data-kind=variable]').count(),
    0,
  )
  await p.click('#connectionMenu [data-kind=function]')
  await count(4)
  assert.equal(await p.locator('article.function').count(), 2)
  await undo()
  await p.mouse.click(...(await middle(0)), { button: 'right' })
  await p.click('[data-act=cut-wire]')
  await wait()
  await count(3)
  await undo()
  console.log('wire gestures passed')
  await drag(await center(handle(0, 0)), await center('.variable', 0.25, 0))
  let pin = await center(handle(0, 0))
  assert.ok(Math.abs(pin[1] - (await center('.variable', 0.25, 0))[1]) < 2)
  await p.reload()
  await wait()
  assert.ok(Math.abs((await center(handle(0, 0)))[1] - pin[1]) < 2)
  await p.locator(handle(0, 0)).click({ button: 'right' })
  await p.click('[data-act=auto-route]')
  await drag(
    await center(handle(0, 0)),
    await center('article.variable:nth-of-type(2)'),
  )
  assert.match(
    await p.locator('[data-slot=a]').getAttribute('title'),
    /Frequency/,
  )
  await undo()
  await drag(await center(handle(0, 1)), await center('.note'))
  assert.equal(await p.locator('[data-slot=a].empty').count(), 1)
  await undo()
  await drag(await center(handle(0, 1)), [350, 108])
  await p.click('#connectionMenu [data-act=disconnect]')
  await count(3)
  await drag(await center('.variable .port'), await center('[data-slot=a]'))
  await count(4)
  console.log('reattach passed')
  await p.locator('[data-slot=b]').click()
  await p.click('[data-act=unbind]')
  await wait()
  await count(3)
  await drag(
    await center('[data-slot=b]'),
    await center('article.variable:nth-of-type(2)'),
  )
  await count(4)
  await p.locator('.function .head').dblclick()
  await p.click('#toggleSource')
  await p.fill('dialog textarea', 'height*sin(rate*x)+offset')
  await p.click('button[type=submit]')
  await wait()
  assert.equal(await p.locator('.function .empty').count(), 3)
  await p.screenshot({ path: '../../work/slots.png' })
  await p.click('.function [data-act=generate]')
  await wait()
  assert.equal(await p.locator('.function .filled').count(), 3)
  await p.screenshot({ path: '../../work/linked.png' })
  await p.click('[data-slot=height]')
  await p.locator('dialog [data-source]').first().click()
  await wait()
  assert.match(
    await p.locator('[data-slot=height]').getAttribute('title'),
    /Amplitude/,
  )
  await p.reload()
  await wait()
  assert.match(
    await p.locator('[data-slot=height]').getAttribute('title'),
    /Amplitude/,
  )
  assert.deepEqual(errors, [])
  console.log('PASS')
} finally {
  await p?.screenshot({ path: '../../work/lastwire.png' })
  await browser?.close()
  server.kill()
}
