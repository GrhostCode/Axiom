import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { plotView } from './src/plots.js'
import { compile } from './src/model.js'
import { node, board } from './src/model.js'
for (let [text, x, y, result] of [
  ['y = 2', 4, 0, 2],
  ['f(x) = 2x + 3', 4, 0, 11],
  ['x² + y² = 25', 3, 4, 0],
  ['x = 5', 5, 1, 0],
  ['z = x*y', 2, 3, 6],
  ['y = x < 0 ? -x : x', -2, 0, 2],
]) {
  let n = node(text.startsWith('z') ? 'surface' : 'function', 0, 0, null, text)
  const r = compile(board('', '', [n])).get(n.id)
  assert.equal(r.error, undefined)
  assert.equal(r.fn(x, y), result)
}
let dir = fs.mkdtempSync('/tmp/axiom-input-')
const workspace = dir + '/workspace.json'
let page = board(
  'Routing',
  'Math',
  [
    node('variable', 0, 90, 'Gain', 'a'),
    node('function', 735, 20, 'Output', 'a*sin(x)'),
    node('block', 350, 115),
    node('surface', 300, 335, 'Surface', 'cos(x)+sin(y)'),
  ],
  [[0, 1]],
)
fs.writeFileSync(workspace, JSON.stringify({ boards: [page], folders: [] }))
const saved = () => JSON.parse(fs.readFileSync(workspace)).boards[0]
let server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, AXIOM_VAULT: dir, AXIOM_PORT: '43918' },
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
  await p.goto('http://127.0.0.1:43918/')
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
  await wait()

  await p.screenshot({ path: '../../work/routing.png' })
  const clear = async () =>
    assert.ok(
      await p.locator('.hit').evaluate((path) => {
        let rect = document
          .querySelector('article.block')
          .getBoundingClientRect()
        for (let i = 1; i < path.getTotalLength(); i += 2) {
          let pt = path.getPointAtLength(i).matrixTransform(path.getScreenCTM())
          if (
            pt.x > rect.x &&
            pt.x < rect.right &&
            pt.y > rect.y &&
            pt.y < rect.bottom
          )
            return false
        }
        return true
      }),
    )
  await clear()
  let m = await middle(0)
  await p.keyboard.down('Shift')
  await drag(m, [m[0], m[1] + 120])
  await p.keyboard.up('Shift')
  await count(1)
  await clear()
  assert.equal(await p.locator('.bend').count(), 1)
  await p.reload()
  await wait()
  let a = await center('.bend')
  await drag(a, [a[0] + 20, a[1] + 17])
  await clear()
  await p.locator('.bend').click({ button: 'right' })
  await p.click('[data-act=clear-bends]')
  assert.equal(await p.locator('.bend').count(), 0)
  console.log('routes passed')
  let fc = '.function canvas',
    sc = '.surface canvas'
  let pos = await center(fc)
  await p.mouse.click(...pos, { button: 'right' })
  await p.screenshot({ path: '../../work/menu3.png' })
  assert.equal(await p.locator('dialog:modal').count(), 0)
  await p.click('#connectionMenu [data-act=edit]')
  await p.click('#toggleSource')
  await p.fill('dialog textarea', 'y = 2')
  await wait()
  await p.screenshot({ path: '../../work/editor3.png' })
  assert.equal(await p.locator('dialog:modal').count(), 0)
  await p.click('button[type=submit]')
  await wait()
  await p.waitForSelector(fc)
  pos = await center(fc)
  await drag(pos, [pos[0] + 35, pos[1] + 30])
  let f = saved().nodes[1]
  assert.ok(f.offset < 0 && f.center > 0)
  const before = await p.locator('#percent').innerText()
  for (let selector of [fc, sc]) {
    await p.mouse.move(...(await center(selector)))
    await p.keyboard.down('Control')
    await p.mouse.wheel(0, -140)
    await p.keyboard.up('Control')
    await p.waitForTimeout(550)
  }
  assert.equal(await p.locator('#percent').innerText(), before)
  assert.ok(saved().nodes[1].magnify > 1 && saved().nodes[3].magnify > 1)
  pos = await center(sc)
  await drag(pos, [pos[0] + 32, pos[1] + 25])
  let surf = saved().nodes[3]
  assert.ok(surf.angle < 0.58 && surf.tilt > 0.53)
  await p.locator('.function [data-act=homeplot]').click()
  await wait()
  assert.equal(saved().nodes[1].magnify, undefined)
  const wheelAt = async (rx, ry, axis, delta) => {
    await p.mouse.move(...(await center(fc, rx, ry)))
    assert.equal(await p.getAttribute(fc, 'data-axis'), axis)
    await p.keyboard.down('Control')
    await p.mouse.wheel(0, delta)
    await p.keyboard.up('Control')
    await p.waitForTimeout(500)
    return saved().nodes[1]
  }
  const xOnly = await wheelAt(0.8, 0.5, 'x', -140)
  assert.ok(xOnly.zoomX > 1 && !xOnly.zoomY)
  assert.equal(xOnly.center, undefined)
  const yOnly = await wheelAt(
    0.5 - (xOnly.offset * xOnly.zoomX) / (2 * (xOnly.range || 6.28)),
    0.25,
    'y',
    140,
  )
  assert.ok(yOnly.zoomY < 1 && yOnly.zoomX === xOnly.zoomX)
  assert.equal(yOnly.offset, xOnly.offset)
  await p.click('[data-act=equalaxes]')
  await wait()
  const equal = saved().nodes[1]
  const dimensions = async (sel) =>
    p
      .locator(sel)
      .evaluate((c) => ({
        clientWidth: c.clientWidth,
        clientHeight: c.clientHeight,
      }))
  const view = plotView(equal, await dimensions(fc))
  assert.ok(Math.abs(view.sx - view.sy) < 1e-8)
  assert.equal(equal.offset, yOnly.offset)
  assert.equal(equal.center, yOnly.center)
  const crop = async (sel) =>
    p.locator(sel).evaluate((c) => {
      const data = c
        .getContext('2d')
        .getImageData(c.width / 2 - 85, c.height / 2 - 85, 170, 170).data
      return Array.from(data).filter((_, i) => i % 4 === 3)
    })
  for (const [selector, kind] of [
    [fc, 'function'],
    [sc, 'surface'],
  ]) {
    const corner = await center('.' + kind + ' .resize')
    const prior = await crop(selector)
    const before = await dimensions(selector)
    await drag(corner, [corner[0] - 50, corner[1] - 33])
    const after = await dimensions(selector)
    assert.ok(
      after.clientWidth < before.clientWidth &&
        after.clientHeight < before.clientHeight,
    )
    const pixels = await crop(selector)
    const match =
      pixels.filter((v, i) => Math.abs(v - prior[i]) < 8).length / pixels.length
    console.log(kind, 'center crop match', match)
    assert.ok(match > 0.95)
  }
  const resized = plotView(saved().nodes[1], await dimensions(fc))
  assert.equal(view.sx, resized.sx)
  assert.equal(view.sy, resized.sy)
  await p.reload()
  await wait()
  await p.waitForSelector('.function .equal')
  assert.deepEqual(errors, [])
  console.log('PASS')
} finally {
  await p?.screenshot({ path: '../../work/lastplot.png' })
  await browser?.close()
  server.kill()
}
