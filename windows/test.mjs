import { _electron } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const packaged = process.platform === 'win32'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'axiom-desktop-'))
const executablePath = process.argv[2]
const env = {
  ...process.env,
  AXIOM_PORT: '43942',
  XDG_DATA_HOME: tmp,
  LOCALAPPDATA: tmp,
  AXIOM_VAULT: path.join(tmp, 'Vault'),
}
const app = await _electron.launch({
  executablePath,
  env,
  timeout: 20000,
  args: [
    '--user-data-dir=' + path.join(tmp, 'profile'),
    ...(packaged
      ? []
      : [
          '--no-sandbox',
          '--ozone-platform=headless',
          '--disable-gpu',
          'windows/start.cjs',
        ]),
  ],
})
try {
  const page = await app.firstWindow({ timeout: 12000 })
  page.setDefaultTimeout(7000)
  await page.waitForSelector('article.function')
  assert.equal(await page.locator('[data-act=compile]').count(), 0)
  await page.dispatchEvent('[data-act=settings]', 'click')
  await page.click('[data-page="7"]')
  await page.waitForSelector('.updateVersion:not(:empty)')
  await page.click('#preferences .cancel')
  await page.click('[data-act=export]')
  await page.waitForSelector('[data-act="download:HTML"]')
  await page.click('dialog [data-act=close]')
  await page.waitForFunction(() => window.axiomClean())
  assert.ok(fs.existsSync(path.join(env.AXIOM_VAULT, 'workspace.json')))
  if (packaged) {
    const response = execFileSync(
      executablePath,
      [
        path.join(path.dirname(executablePath), 'resources/app/server.mjs'),
        'mcp',
      ],
      {
        env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
        input:
          '{"id":1,"method":"tools/call","params":{"name":"inspect","arguments":{}}}\n',
        encoding: 'utf8',
        timeout: 10000,
      },
    )
    assert.match(response, /Enable Agent control/)
  }
  console.log('Desktop workspace, save and export passed')
} finally {
  await app.close()
}
