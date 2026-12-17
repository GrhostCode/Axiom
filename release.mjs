import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
import { assetName, current } from './updates.mjs'
if (
  process.env.GITHUB_REF_TYPE === 'tag' &&
  process.env.GITHUB_REF_NAME !== 'v' + current
)
  throw Error('Tag does not match package version')
const files = {}
for (const name of [
  'server.mjs',
  'updates.mjs',
  'windows/main.cjs',
  ...fs
    .readdirSync('dist', { recursive: true })
    .filter((f) => fs.statSync('dist/' + f).isFile())
    .map((f) => 'dist/' + f.replaceAll('\\', '/')),
]) {
  files[name] = fs.readFileSync(name).toString('base64')
}
files['package.json'] = Buffer.from(
  JSON.stringify({ type: 'module', name: 'axiom', version: current }),
).toString('base64')
fs.writeFileSync(assetName, gzipSync(JSON.stringify(files)))
