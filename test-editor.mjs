import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { node, board, compile } from './src/model.js'
const tmp = fs.mkdtempSync('/tmp/axiom-editor-')
const saved = () =>
  JSON.parse(fs.readFileSync(tmp + '/workspace.json')).boards[0]
let b = board('Input test', 'Math', [
  node('function', 0, 0, 'Signal', 'sin(x)'),
])
fs.writeFileSync(
  tmp + '/workspace.json',
  JSON.stringify({ boards: [b], folders: [] }),
)
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, AXIOM_PORT: '43920', AXIOM_VAULT: tmp },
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
  await p.goto('http://127.0.0.1:43920/')
  const wait = () => p.waitForTimeout(460)
  const text = () => p.locator('dialog textarea').inputValue()
  const open = async () => {
    await p.locator('.function .head').dblclick()
    await p.waitForSelector('.expression math-field')
    await wait()
  }
  const save = async () => {
    await p.click('dialog [type=submit]')
    await wait()
  }
  const type = async (s) => {
    await p.locator('.expression math-field').click()
    await p.keyboard.press('Control+a')
    await p.keyboard.type(s, { delay: 22 })
    await p.waitForTimeout(120)
    console.log('Typed', s, 'got', await text())
  }
  await wait()
  const header = p.locator('.function .head')
  const original = await header.boundingBox()
  await header.click({ button: 'right' })
  await p.click('#connectionMenu [data-act=edit]')
  await p.waitForSelector('.expression math-field')
  await wait()
  assert.deepEqual(await header.boundingBox(), original)
  const editor = p.locator('dialog[open]')
  let bounds = await editor.boundingBox()
  assert.ok(Math.abs(bounds.x - original.x - original.width / 2) < 20)
  const grip = await p.locator('dialog h2>span').boundingBox()
  await p.mouse.move(grip.x + 6, grip.y + 6)
  await p.mouse.down()
  await p.mouse.move(grip.x - 120, grip.y - 60, { steps: 5 })
  await p.mouse.up()
  assert.ok((await editor.boundingBox()).x < bounds.x - 110)
  await type('height*sin(x)')
  assert.equal(await text(), 'height*sin(x)')
  await p.fill('[aria-label="height value"]', '50')
  await p.screenshot({ path: '../../work/draft50.png' })
  const box = await p.locator('.expression math-field').boundingBox()
  await p.mouse.move(box.x + box.width - 8, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x - 460, box.y + 15, { steps: 14 })
  await p.mouse.up()
  await wait()
  assert.equal(await p.locator('dialog[open]').count(), 1)
  assert.equal(saved().nodes.length, 1)
  await save()
  assert.equal(saved().nodes.length, 2)
  assert.equal(saved().nodes[1].title, 'height')
  assert.equal(saved().nodes[1].value, 50)
  assert.equal(saved().edges[0][2], 'height')
  assert.equal(
    compile(saved())
      .get(b.nodes[0].id)
      .fn(Math.PI / 2),
    50,
  )
  await open()
  let slider = p.locator('.variable input[type=range]')
  await slider.focus()
  await p.keyboard.press('ArrowRight')
  await wait()
  assert.equal(+(await p.inputValue('[aria-label="height value"]')), 50.1)
  await p.fill('[aria-label="height value"]', '75.25')
  await p.click('#newVariable')
  await p.fill('#newName', 'offset')
  await p.fill('#newValue', '-20')
  await save()
  console.log(saved().nodes.map((n) => [n.text, n.value]))
  assert.equal(saved().nodes.length, 3)
  assert.equal(saved().nodes[1].value, 75.25)
  assert.equal(saved().nodes[2].value, -20)
  await p.reload()
  await wait()
  await open()
  await p.screenshot({ path: '../../work/editor50.png' })
  assert.equal(+(await p.inputValue('[aria-label="height value"]')), 75.25)
  await p.fill('[aria-label="height value"]', '9')
  await p.click('dialog .actions [data-act=close]')
  await wait()
  assert.equal(saved().nodes[1].value, 75.25)
  await open()
  await type('y=2')
  assert.equal(await text(), 'y=2')
  await type('height*x^2')
  assert.equal(await text(), 'height*x^2')
  await p.click('#toggleSource')
  const t = await p.locator('dialog textarea').boundingBox()
  await p.mouse.move(t.x + t.width - 6, t.y + 12)
  await p.mouse.down()
  await p.mouse.move(500, t.y + 10, { steps: 10 })
  await p.mouse.up()
  assert.equal(await p.locator('dialog[open]').count(), 1)
  await p.click('dialog .actions [data-act=close]')
  await p.click('[data-act="insert:function"]')
  await p.waitForSelector('.expression math-field')
  await wait()
  assert.equal(await text(), 'sin(x)')
  await p.click('#newVariable')
  await p.fill('#newName', 'height')
  await p.fill('#newValue', '50')
  await save()
  assert.equal(saved().nodes.at(-1).title, 'height')
  assert.equal(saved().nodes.at(-1).value, 50)
  assert.equal(saved().edges.at(-1)[2], 'height')
  await p.setViewportSize({ width: 970, height: 640 })
  await wait()
  await p.mouse.click(951, 592, { button: 'right' })
  const menu = await editor.boundingBox()
  assert.ok(
    menu.x >= 0 &&
      menu.y >= 0 &&
      menu.x + menu.width <= 970 &&
      menu.y + menu.height <= 640,
  )
  await p.keyboard.press('Escape')
  await p.keyboard.press('n')
  await p.keyboard.press('Enter')
  await p.fill('dialog textarea', 'My text')
  await p.locator('dialog textarea').selectText()
  await p.keyboard.press('Control+b')
  assert.equal(await text(), '**My text**')
  await p.click('.writingTools button:last-child')
  assert.equal(await p.innerText('.notePreview strong'), 'My text')
  await p.click('.writingTools button:last-child')
  assert.equal(await text(), '**My text**')
  await p.keyboard.press('Control+Enter')
  await wait()
  assert.equal(
    fs.readFileSync(tmp + '/' + saved().nodes.at(-1).file, 'utf8'),
    '**My text**',
  )
  assert.deepEqual(errors, [])
  console.log('PASS')
} finally {
  await p?.screenshot({ path: '../../work/end-editor.png' })
  await browser?.close()
  server.kill()
}
