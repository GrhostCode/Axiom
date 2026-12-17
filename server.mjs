import { createUpdater } from './updates.mjs'
import http from 'node:http'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

import { fileURLToPath } from 'node:url'
import readline from 'node:readline'
const here = fileURLToPath(new URL('.', import.meta.url)),
  root = process.env.AXIOM_VAULT || path.join(os.homedir(), 'Documents/Axiom'),
  port = Number(process.env.AXIOM_PORT || 43871),
  host = '127.0.0.1:' + port
const windows = process.platform === 'win32'
const dir = windows
  ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'Axiom', 'runtime')
  : path.join(
      process.env.XDG_RUNTIME_DIR || os.tmpdir(),
      'axiom-' + process.getuid(),
    )
const pipeFile = path.join(dir, port + '.pipe')
function endpoint() {
  if (!windows) return path.join(dir, port + '.sock')
  const key = fs.readFileSync(pipeFile, 'utf8')
  if (!/^[a-f0-9-]{36}$/.test(key)) throw Error('Invalid pipe')
  return '\\\\.\\pipe\\axiom-' + key
}
export const address = 'http://' + host
const props = {
  id: 'string',
  target: 'string',
  input: 'string',
  output: 'string',
  kind: 'string',
  title: 'string',
  text: 'string',
  x: 'number',
  y: 'number',
  value: 'number',
  sampleX: 'number',
  sampleY: 'number',
  outputIndex: 'number',
  metric: 'string',
  test: 'string',
  Then: 'number',
  Else: 'number',
  fnName: 'string',
  gate: 'string',
  seconds: 'number',
  R: 'number',
  G: 'number',
  play: 'number',
  pitch: 'number',
  volume: 'number',
  pan: 'number',
  detune: 'number',
  waveform: 'string',
  muted: 'boolean',
  op: 'string',
  A: 'number',
  B: 'number',
  min: 'number',
  max: 'number',
  rate: 'number',
  motion: 'string',
}
const tools = Object.entries({
  open: 'Open page by id',
  inspect: 'Read active board, nodes, links and viewport',
  point: 'Point at node id or viewport x,y',
  focus: 'Select and center node id',
  move: 'Move node id to board x,y',
  add: 'Add kind at board x,y with optional title and text',
  connect: 'Link id to target, using input for the target expression symbol',
  edit: 'Edit title, text, value, zero-based outputIndex, sampleX, sampleY, metric, oscillator min/max/rate/motion (linear or pendulum), or arithmetic op/A/B',
}).map(([name, description]) => ({
  name,
  description,
  inputSchema: {
    type: 'object',
    properties: Object.fromEntries(
      Object.entries(props).map(([k, type]) => [k, { type }]),
    ),
  },
}))
if (process.argv[2] === 'mcp') {
  const send = (o) => console.log(JSON.stringify({ jsonrpc: '2.0', ...o }))
  for await (const line of readline.createInterface({ input: process.stdin })) {
    let m
    try {
      m = JSON.parse(line)
    } catch {
      continue
    }
    let { method, id, params } = m
    if (id === undefined) continue
    if (method === 'initialize')
      send({
        id,
        result: {
          protocolVersion: params.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'axiom', version: '0.2.0' },
        },
      })
    else if (method === 'tools/list') send({ id, result: { tools } })
    else if (method === 'ping') send({ id, result: {} })
    else if (method === 'tools/call') {
      let raw = ''
      const done = (text, isError = false) =>
        send({ id, result: { content: [{ type: 'text', text }], isError } })
      let s
      try {
        s = net.connect(endpoint())
      } catch {
        done('Open Axiom first', true)
        continue
      }
      s.on('connect', () => s.write(JSON.stringify(params) + '\n'))
        .on('data', (b) => (raw += b))
        .on('error', () => done('Open Axiom first', true))
        .on('end', () =>
          done(raw || 'Disconnected', !raw || raw.startsWith('Error')),
        )
    } else send({ id, error: { code: -32601, message: 'Unknown method' } })
  }
} else {
  fs.mkdirSync(root, { recursive: true })
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (
    !windows &&
    (fs.lstatSync(dir).uid !== process.getuid() ||
      fs.lstatSync(dir).mode & 63 ||
      !fs.lstatSync(dir).isDirectory())
  )
    throw Error('Unsafe socket directory')
  const index = path.join(root, 'workspace.json'),
    read = (f) => fs.readFileSync(f, 'utf8')
  function atomic(f, data) {
    let temp = f + '.' + randomUUID()
    fs.writeFileSync(temp, data, { flag: 'wx', mode: 0o600 })
    fs.renameSync(temp, f)
  }
  function load() {
    let data = fs.existsSync(index) ? JSON.parse(read(index)) : null
    for (const b of data?.boards || [])
      for (const n of b.nodes)
        if (n.file) {
          if (!/^[\w-]+\.md$/.test(n.file)) throw Error('Invalid note path')
          const f = path.join(root, n.file)
          if (!fs.lstatSync(f).isFile()) throw Error('Expected regular file')
          n.text = read(f)
        }
    return {
      data,
      rev: createHash('sha256').update(JSON.stringify(data)).digest('hex'),
    }
  }
  if (process.argv[2] === 'check') {
    console.log(JSON.stringify(load()))
    process.exit()
  }
  const update = createUpdater()
  const clients = new Map(),
    waiting = new Map()
  const server = http.createServer(async (req, res) => {
    const end = (s, c = 200) => {
      res.writeHead(c, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(s))
    }
    try {
      if (
        req.headers.host !== host ||
        (req.headers.origin && req.headers.origin !== 'http://' + host) ||
        !['none', 'same-origin', undefined].includes(
          req.headers['sec-fetch-site'],
        )
      )
        return end('Forbidden', 403)
      res.setHeader('X-Frame-Options', 'DENY')
      res.setHeader('Cache-Control', 'no-store')
      let url = req.url
      if (url === '/') url = '/index.html'
      if (
        /^\/(index\.html|app\.(css|js)|mathlive\.min\.js|fonts\/[\w.-]+\.woff2?|axiom\.svg)$/.test(
          url,
        )
      ) {
        res.setHeader(
          'Content-Type',
          {
            js: 'text/javascript',
            css: 'text/css',
            html: 'text/html',
            svg: 'image/svg+xml',
          }[url.split('.').pop()] || 'font/woff2',
        )
        return res.end(fs.readFileSync(here + 'dist' + url))
      }
      if (!req.headers['x-axiom'] && !url.startsWith('/events/'))
        return end('Forbidden', 403)
      if (url.startsWith('/events/')) {
        let id = url.slice(8)
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write(': ready\n\n')
        clients.set(id, res)
        res.on('close', () => {
          if (clients.get(id) === res) clients.delete(id)
        })
        return
      }
      if (url === '/load') return end({ ...load(), root })
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 25000000) throw Error('Workspace too large')
      }
      let p = JSON.parse(body)
      if (url === '/updates') {
        if (process.env.AXIOM_DESKTOP_UPDATES !== '1')
          return end({ disabled: true })
        return end(await update(p.action))
      }
      if (url === '/save') {
        if (p.rev !== load().rev)
          return end(
            'Vault changed elsewhere. Export your changes before reloading.',
            409,
          )
        for (const b of p.data.boards)
          for (const n of b.nodes)
            if (n.kind === 'note') {
              if (!/^[\w-]+$/.test(n.id)) throw Error('Invalid id')
              n.file = n.id + '.md'
              let f = path.join(root, n.file)
              if (!fs.existsSync(f) || read(f) !== n.text) atomic(f, n.text)
              delete n.text
            }
        atomic(index, JSON.stringify(p.data, null, 2))
        return end(load().rev)
      }
      if (url === '/reply') {
        waiting.get(p.key)?.(JSON.stringify(p.result))
        return end(true)
      }
      end('Unknown endpoint', 404)
    } catch (e) {
      end(e.message, 500)
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  if (windows) atomic(pipeFile, randomUUID())
  const sock = endpoint()
  if (!windows && fs.existsSync(sock)) fs.unlinkSync(sock)
  await new Promise((resolve, reject) => {
    net
      .createServer((s) => {
        let raw = ''
        s.on('error', () => {})
        s.on('data', (buf) => {
          raw += buf
          if (!raw.includes('\n')) return
          const client = [...clients.values()].at(-1)
          if (!client)
            return s.end('Error: Enable Agent control in Axiom settings.')
          const key = randomUUID(),
            timer = setTimeout(() => finish('Error: No response'), 12000)
          function finish(msg) {
            clearTimeout(timer)
            waiting.delete(key)
            s.end(msg)
          }
          waiting.set(key, finish)
          try {
            client.write(
              'data: ' + JSON.stringify({ key, ...JSON.parse(raw) }) + '\n\n',
            )
          } catch {
            finish('Error: Invalid request')
          }
        })
      })
      .once('error', reject)
      .listen(sock, resolve)
  })
  console.log(address)
}
