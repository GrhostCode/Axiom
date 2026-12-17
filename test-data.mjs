import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { node, board, compile } from './src/model.js'
const tmp = fs.mkdtempSync('/tmp/axiom-data-')
const saved = () =>
  JSON.parse(fs.readFileSync(tmp + '/workspace.json')).boards[0]
let b = board('Input test', 'Math', [
  node('function', 0, 0, 'Signal', 'sin(x)'),
  node('physics', -400, 0, 'Bob', '2'),
  node('function', 515, 0, 'Result', 'input+motion*x'),
  node('variable', -390, 335, 'Size', 'size'),
])
fs.writeFileSync(
  tmp + '/workspace.json',
  JSON.stringify({ boards: [b], folders: [] }),
)
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, AXIOM_PORT: '43924', AXIOM_VAULT: tmp },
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
  await p.goto('http://127.0.0.1:43924/')
  const wait = () => p.waitForTimeout(460)

  const open = async () => {
    await p.locator('.function .head').first().dblclick()
    await p.waitForSelector('.expression math-field')
    await wait()
  }
  const save = async () => {
    await p.click('dialog [type=submit]')
    await wait()
  }
  await wait()
  await open()
  await p.click('#toggleSource')
  await p.click('#addEq')
  await p.fill('dialog textarea', 'x^2')
  await p.selectOption('[name=outputIndex]', '1')
  await p.fill('[name=sampleX]', '2')
  assert.equal(await p.innerText('#sampleResult'), 'y = 4')
  await save()
  assert.equal(saved().nodes[0].text, 'sin(x)\nx^2')
  assert.equal(saved().nodes[0].outputIndex, 1)
  assert.equal(
    await p.locator('.function').first().locator('.formula .katex').count(),
    2,
  )
  const pin = p.locator('[data-socket=motion]')
  const color = await pin.evaluate((el) => el.style.getPropertyValue('--pin'))
  for (const [key, i] of [
    ['input', 0],
    ['motion', 1],
  ]) {
    await p.click('[data-socket=' + key + ']')
    await p.click('[data-source="' + b.nodes[i].id + '"]')
    await wait()
  }
  assert.equal(
    await p
      .locator('.physics')
      .evaluate((el) => el.style.getPropertyValue('--color')),
    color,
  )
  assert.equal(await p.innerText('[data-slot=input] span'), '= 4')
  const [a, c] = await p
    .locator('.function')
    .first()
    .locator('.formula > div')
    .evaluateAll((els) =>
      els.map((el) => getComputedStyle(el).color.match(/\d+/g).map(Number)),
    )
  assert.ok(Math.hypot(...a.map((v, i) => v - c[i])) > 56)
  await p.click('[data-slot=motion]')
  await p.click('[data-act=unbind]')
  assert.equal(
    await pin.evaluate((el) => el.style.getPropertyValue('--pin')),
    color,
  )
  await pin.click()
  await p.click('[data-source="' + b.nodes[1].id + '"]')
  await wait()
  const motion = () => p.innerText('[data-slot=motion] span')
  let before = await motion()
  await wait()
  assert.notEqual(await motion(), before)
  await p.screenshot({ path: tmp + '/live.png' })
  const width = () =>
    p
      .locator('.variable input')
      .evaluate((el) => el.getBoundingClientRect().width)
  const prev = await width()
  const box = await p.locator('.variable .resize').boundingBox()
  await p.mouse.move(box.x + 5, box.y + 5)
  await p.mouse.down()
  await p.mouse.move(box.x + 100, box.y + 75, { steps: 8 })
  await p.mouse.up()
  assert.ok((await width()) > prev * 1.25)
  const boardView = () =>
    p.locator('#world').evaluate((el) => el.style.transform)
  const originalView = await boardView()
  await p.click('[data-act=settings]')
  await wait()
  const win = p.locator('#preferences')
  const initial = await win.boundingBox()
  assert.ok(initial.width < 1200 && initial.height < 800)
  const cursor = (sel) =>
    p
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).cursor)
  const arrow = await cursor('body')
  assert.match(arrow, /data:image/)
  for (const sel of [
    '.settingsBar',
    '.settingsMain',
    '#preferences nav button',
    '[name=motion]',
    '[name=size]',
    '[name=accent]',
    '[name=theme]',
    '.settingsActions button',
    '.function canvas',
    '.resize',
    '.handle',
  ]) {
    assert.equal(await cursor(sel), arrow, sel)
  }
  await p.mouse.move(initial.x + 200, initial.y + 25)
  await p.mouse.down()
  await p.mouse.move(initial.x + 370, initial.y + 110, { steps: 10 })
  await p.mouse.up()
  const moved = await win.boundingBox()
  assert.ok(moved.x > initial.x + 150 && moved.y > initial.y + 70)
  assert.equal(await boardView(), originalView)
  await p.click('[data-act=settings]')
  assert.equal(await win.count(), 1)
  await p.click('#preferences [data-page="3"]')
  await p.waitForTimeout(250)
  await p.screenshot({ path: tmp + '/settings.png' })
  await p.fill('[name=precision]', '2')
  await p.click('.roll')
  assert.ok((await win.boundingBox()).height < 60)
  await p.click('.roll')
  assert.equal(await p.inputValue('[name=precision]'), '2')
  await p.setViewportSize({ width: 560, height: 490 })
  await wait()
  const small = await win.boundingBox()
  assert.ok(
    small.x >= 0 &&
      small.y >= 0 &&
      small.x + small.width <= 560 &&
      small.y + small.height <= 490,
  )
  await p.setViewportSize({ width: 1440, height: 900 })
  await wait()

  await p.click('#preferences [data-page="4"]')
  await p.uncheck('[name=running]')
  await p.click('#preferences button[type=submit]')
  await wait()
  before = await motion()
  await wait()
  assert.equal(before, await motion())
  await p.click('[data-act=settings]')
  await p.click('#preferences [data-page="5"]')
  await p.uncheck('[name=pointer]')
  await p.click('#preferences button[type=submit]')
  await p.click('[data-act=settings]')
  assert.doesNotMatch(await cursor('.settingsBar'), /data:image/)
  await p.keyboard.press('Escape')
  assert.equal(await win.count(), 0)

  await p.mouse.move(400, 680)
  await p.mouse.wheel(0, 2500)
  await wait()
  assert.ok(
    await p
      .locator('#stage')
      .evaluate((el) => parseFloat(el.style.backgroundSize) >= 16),
  )
  assert.deepEqual(errors, [])
  const surface = node('surface', 0, 0, 'Layers', 'x+y\nx*y', {
    sampleX: 2,
    sampleY: 4,
    outputIndex: 1,
  })
  const table = node('table', 0, 0, 'Data', 'name,value\nfirst,{{number}}')
  const note = node('note', 0, 0, 'Note', 'Result {{result}}')
  const chain = board('Aggregate', 'Math', [note, table, surface])
  chain.edges = [
    [surface.id, table.id, 'number'],
    [table.id, note.id, 'result'],
  ]
  const result = compile(chain)
  assert.equal(result.get(surface.id).series.length, 2)
  assert.equal(result.get(note.id).text, 'Result 8')
  console.log('PASS')
} finally {
  if (p) await p.screenshot({ path: tmp + '/enddata.png' })
  await browser?.close()
  server.kill()
}
