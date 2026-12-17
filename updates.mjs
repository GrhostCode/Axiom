import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { gunzipSync } from 'node:zlib'

export const repo = 'GrhostCode/Axiom'
const api = 'https://api.github.com/repositories/1500079119/releases/latest'
export const assetName = 'Axiom-update-v1.gz'
export const current = JSON.parse(
  fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
).version
const root =
  process.platform === 'win32'
    ? process.env.LOCALAPPDATA || os.homedir()
    : process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share')
export const directory = path.join(root, 'Axiom', 'updates-v1')
const versionPattern = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/
export function newer(a, b) {
  if (!versionPattern.test(a) || !versionPattern.test(b)) return false
  const x = a.split('.').map(Number),
    y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}
function read(dir, name) {
  const p = path.join(dir, name)
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null
}
function write(dir, name, content) {
  fs.mkdirSync(path.dirname(path.join(dir, name)), {
    recursive: true,
    mode: 0o700,
  })
  const f = path.join(dir, name),
    tmp = f + '.' + randomUUID()
  fs.writeFileSync(tmp, content, { flag: 'wx', mode: 0o600 })
  fs.renameSync(tmp, f)
}
const digest = (data) =>
  'sha256:' + createHash('sha256').update(data).digest('hex')
const required = [
  'server.mjs',
  'updates.mjs',
  'package.json',
  'windows/main.cjs',
  'dist/app.js',
  'dist/app.css',
  'dist/index.html',
  'dist/mathlive.min.js',
  'dist/axiom.svg',
]
function validate(data, info) {
  if (digest(data) !== info.digest) throw Error('Update checksum mismatch')
  const files = JSON.parse(
    gunzipSync(data, { maxOutputLength: 64 * 1024 * 1024 }),
  )
  for (const file of required)
    if (!files[file]) throw Error('Incomplete update')
  for (const [name, encoded] of Object.entries(files)) {
    if (
      typeof encoded !== 'string' ||
      (!required.includes(name) &&
        !/^dist\/(fonts\/[\w.-]+\.woff2?|[\w.-]+\.txt)$/.test(name))
    )
      throw Error('Unexpected update file')
  }
  if (
    JSON.parse(Buffer.from(files['package.json'], 'base64')).version !==
    info.version
  )
    throw Error('Update version mismatch')
  return files
}
function installed(dir, base) {
  const info = read(dir, 'active.json')
  return info &&
    newer(info.version, base) &&
    /^[a-f0-9-]{36}$/.test(info.folder) &&
    fs.existsSync(path.join(dir, info.folder, 'server.mjs'))
    ? info
    : null
}
// Activation happens before importing the desktop app. Never modify the bundled copy.
export function activePath(dir = directory, base = current) {
  const active = installed(dir, base)
  return active ? path.join(dir, active.folder) : null
}
export function activate(dir = directory, base = current) {
  const active = installed(dir, base)
  const pending = read(dir, 'pending.json')
  if (pending && newer(pending.version, active?.version || base)) {
    const files = validate(
      fs.readFileSync(path.join(dir, 'pending.gz')),
      pending,
    )
    const folder = randomUUID()
    for (const [name, encoded] of Object.entries(files))
      write(path.join(dir, folder), name, Buffer.from(encoded, 'base64'))
    write(dir, 'active.json', JSON.stringify({ ...pending, folder }))
    fs.unlinkSync(path.join(dir, 'pending.json'))
    fs.unlinkSync(path.join(dir, 'pending.gz'))
    return path.join(dir, folder)
  }
  return active ? path.join(dir, active.folder) : null
}
async function download(url, limit, fetcher) {
  const res = await fetcher(url, {
    signal: AbortSignal.timeout(45000),
    headers: { 'User-Agent': 'Axiom-desktop/' + current },
  })
  if (!res.ok)
    throw Error('GitHub returned ' + res.status + '. Try again later.')
  if (res.url && !res.url.startsWith('https://'))
    throw Error('Insecure update redirect')
  let size = 0
  const parts = []
  for await (const part of res.body) {
    size += part.length
    if (size > limit) throw Error('Update exceeds size limit')
    parts.push(part)
  }
  return Buffer.concat(parts)
}
export function createUpdater(
  dir = directory,
  base = current,
  fetcher = fetch,
) {
  let busy, latest
  function status() {
    const pending = read(dir, 'pending.json')
    return {
      current: base,
      repo,
      ready: pending && newer(pending.version, base) ? pending : null,
      latest,
    }
  }
  async function check(stage) {
    const release = JSON.parse(await download(api, 1024 * 1024, fetcher))
    const version = release.tag_name?.slice(1)
    if (
      release.draft ||
      release.prerelease ||
      release.tag_name !== 'v' + version ||
      !versionPattern.test(version)
    )
      throw Error('No stable Axiom release found')
    latest = {
      version,
      notes: String(release.body || '').slice(0, 3000),
      available: newer(version, base),
    }
    if (!stage || !latest.available) return status()
    const ready = status().ready
    if (ready && !newer(version, ready.version)) {
      try {
        if (
          digest(fs.readFileSync(path.join(dir, 'pending.gz'))) === ready.digest
        )
          return status()
      } catch {}
    }
    const asset = release.assets.find((a) => a.name === assetName)
    if (!asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest))
      throw Error('Release has no verified update package')
    const info = { version, notes: latest.notes, digest: asset.digest }
    const data = await download(
      'https://github.com/' +
        repo +
        '/releases/download/v' +
        version +
        '/' +
        assetName,
      32 * 1024 * 1024,
      fetcher,
    )
    validate(data, info)
    write(dir, 'pending.gz', data)
    write(dir, 'pending.json', JSON.stringify(info))
    return status()
  }
  return async (action) => {
    if (action === 'status') return status()
    if (!['check', 'download'].includes(action))
      throw Error('Unknown update request')
    if (busy) await busy
    busy = check(action === 'download')
    try {
      return await busy
    } finally {
      busy = null
    }
  }
}
