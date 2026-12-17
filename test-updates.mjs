import {
  createUpdater,
  activate,
  newer,
  assetName,
  current,
} from './updates.mjs'
import { createHash } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'update-test-'))
const original = fs.readFileSync(assetName)
let payload = original
const sha = (data) =>
  'sha256:' + createHash('sha256').update(data).digest('hex')
const release = {
  tag_name: 'v' + current,
  body: 'Release notes',
  assets: [{ name: assetName, digest: sha(original) }],
}
const fetcher = async (url) =>
  new Response(url.includes('/latest') ? JSON.stringify(release) : payload)
const client = createUpdater(dir, '0.0.1', fetcher)
assert.ok(newer('0.10.0', '0.9.9'))
assert.ok(!newer('1.0.1-rc', '1.0.0'))
assert.ok(!(await createUpdater(dir, current, fetcher)('download')).ready)
assert.ok((await client('check')).latest.available)
assert.ok(!(await client('status')).ready)
payload = Buffer.from('invalid')
await assert.rejects(client('download'), /checksum/)
const files = JSON.parse(gunzipSync(original))
payload = gzipSync(JSON.stringify({ ...files, '../escape': 'abc' }))
release.assets[0].digest = sha(payload)
await assert.rejects(client('download'), /Unexpected/)
payload = original
release.assets[0].digest = sha(original)
assert.equal((await client('download')).ready.version, current)
fs.writeFileSync(path.join(dir, 'pending.gz'), 'bad')
assert.throws(() => activate(dir, '0.0.1'), /checksum/)
await client('download')
const folder = activate(dir, '0.0.1')
assert.equal(activate(dir, '0.0.1'), folder)
assert.equal(
  (await import(pathToFileURL(path.join(folder, 'updates.mjs')))).current,
  current,
)
assert.ok(fs.existsSync(path.join(folder, 'windows/main.cjs')))
assert.equal(activate(dir, current), null)
console.log(
  'Version, validation, staging, activation and bundled fallback passed',
)
