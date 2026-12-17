import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { sheet, compile, demo } from './src/model.js'
assert.deepEqual(sheet('a,3\nb,=B1*3\nc,=SUM(B1:B2)\nd,=B4'), [
  ['a', '3'],
  ['b', '9'],
  ['c', '12'],
  ['d', '#ERR'],
])
const wave = demo()[0],
  fn = () =>
    compile(wave)
      .get(wave.nodes[3].id)
      .fn(Math.PI / 4, 0)
assert.equal(fn(), 1.5)
wave.nodes[0].value = 2
assert.equal(fn(), 2)
const tmp = fs.mkdtempSync('/tmp/axiom-test-'),
  env = {
    ...process.env,

    AXIOM_VAULT: tmp,
    AXIOM_PORT: '43893',
  }
let server = spawn(process.execPath, ['server.mjs'], {
  env,
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  await once(server.stdout, 'data')
  browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e)
    console.log(e)
  })
  page.on('console', (e) => {
    if (e.type() === 'error') console.log(e.text().slice(0, 200))
  })
  page.setDefaultTimeout(5000)
  await page.goto('http://127.0.0.1:43893/')
  await page.waitForTimeout(900)
  await page.screenshot({ path: '../../work/check.png' })
  console.log(await page.locator('body').innerText())
  assert.equal(await page.locator('article').count(), 5)
  const click = (a) =>
    page
      .locator('[data-act="' + a + '"]:visible')
      .first()
      .click()
  let slider = page.locator('input[type=range]').first()
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(500)
  await page.reload()
  await page.waitForTimeout(450)
  assert.equal(await slider.inputValue(), '1.6')
  await click('settings')
  await page.click('#preferences [data-page="6"]')
  await page.check('[name=control]')
  await page.click('#preferences button[type=submit]')
  await page.waitForTimeout(250)
  let mcp = spawn(process.execPath, ['server.mjs', 'mcp'], { env })
  mcp.stdin.end(
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { name: 'add', arguments: { kind: 'note', title: 'MCP test' } },
      id: 1,
    }) + '\n',
  )
  let [msg] = await once(mcp.stdout, 'data')
  assert.match(msg.toString(), /MCP test/)
  await page.waitForSelector('#agent:visible')
  await click('undo')
  for (let k of [
    'PNG',
    'SVG',
    'PDF',
    'HTML',
    'OBJ',
    'glTF',
    'GIF',
    'WebM',
    'CSV',
    'JSON',
    'Markdown',
  ]) {
    await click('export')
    let file = page.waitForEvent('download', { timeout: 18000 })
    await click('download:' + k)
    let dl = await file
    const path = await dl.path()
    console.log(k, fs.statSync(path).size)
    if (k === 'PNG') fs.copyFileSync(path, '../../work/test.png')
    if (k === 'HTML') {
      fs.copyFileSync(path, tmp + '/test.html')
      let copy = await browser.newPage()
      await copy.goto('file://' + tmp + '/test.html')
      await copy.waitForSelector('article', { timeout: 3000 })
      await copy.close()
    }
  }
  await click('insert:equation')
  await page.keyboard.press('Enter')
  await page.waitForSelector('math-field')
  await click('math:0')
  await page.click('button[type=submit]')
  await click('add')
  await click('insert:code')
  await click('run')
  await page.waitForTimeout(700)
  assert.equal(await page.locator('output').innerText(), '[]')
  for (let k of [
    'drawing',
    'block',
    'decision',
    'table',
    'chart',
    'kanban',
    'timeline',
    'physics',
    'circuit',
  ]) {
    await click('add')
    await page.locator('dialog [data-act="insert:' + k + '"]').click()
  }
  await click('mode:page')
  await click('mode:source')
  await click('mode:canvas')
  await click('settings')
  await page.selectOption('#preferences [name=theme]', 'Light')
  await page.click('#preferences button[type=submit]')
  assert.equal(await page.locator('[data-act=ai]').count(), 0)
  let fc = page.waitForEvent('filechooser')
  await click('import')
  await (
    await fc
  ).setFiles({
    name: 'Example.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('Hello **World**'),
  })
  await page.waitForSelector('article.note .body strong')
  await page.setViewportSize({ width: 1120, height: 720 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: '../../work/light.png' })
  await click('mode:source')
  await page.fill('textarea', 'Changed text')
  await page.waitForTimeout(600)
  assert.ok(
    fs
      .readdirSync(tmp)
      .some(
        (x) =>
          x.endsWith('.md') &&
          fs.readFileSync(tmp + '/' + x, 'utf8') === 'Changed text',
      ),
  )
  assert.deepEqual(errors, [])
  console.log('PASS')
} finally {
  server.kill()
  await browser?.close()
}
