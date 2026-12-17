import { deviceFields, gates, TonePlayer, waveforms } from './devices.js'
import {
  ports,
  outputFor,
  transforms,
  comparisons,
  replaceGraph,
  validateBlock,
  builderKinds,
} from './blocks.js'
import { operations, maxWaitSeconds } from './signals.js'
import { defaults, showSettings } from './settings'
import { metrics, isPlot, pinPalette } from './model'
import { plotFields, plotEditor, sliderValue } from './function-editor'
import { route } from './route'
import './style.css'
import '@fontsource-variable/inter/index.css'
import 'katex/dist/katex.min.css'
import katex from 'katex'
import { marked } from 'marked'
import clean from 'dompurify'
import * as icons from 'lucide'
import {
  uid,
  types,
  node,
  board,
  demo,
  compile,
  stepModels,
  instantCycle,
  sheet,
  compatible,
  expression,
  outputName,
  slotsFor,
  pinBindings,
  prune,
} from './model'
import { wave, surface, mesh, plotView, axisAt } from './plots'
import { toCanvas, toSvg } from 'html-to-image'
import { GIFEncoder, quantize, applyPalette } from 'gifenc'
const $ = (q, r = document) => r.querySelector(q),
  $$ = (q, r = document) => [...r.querySelectorAll(q)]
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const icon = (name, size = 17) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
  (icons[name] || icons.Circle)
    .map(
      ([k, a]) =>
        '<' +
        k +
        ' ' +
        Object.entries(a)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('') +
  '</svg>'
const btn = (act, ic, label = '', title = '', cls = '') =>
  '<button class="' +
  cls +
  '" data-act="' +
  esc(act) +
  '" title="' +
  esc(title || label || act) +
  '">' +
  (ic ? icon(ic) : '') +
  esc(label) +
  '</button>'
const tex = (s) =>
  katex.renderToString(s, {
    throwOnError: false,
    output: 'html',
    maxSize: 10,
    maxExpand: 500,
  })
function md(s) {
  let el = document.createElement('div')
  el.innerHTML = clean.sanitize(marked.parse(s, { breaks: true }), {
    ALLOWED_TAGS:
      'p h1 h2 h3 h4 strong em del ol ul li pre code blockquote br table tr th td tbody thead hr'.split(
        ' ',
      ),
    ALLOWED_ATTR: [],
  })
  let walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
    texts = []
  while (walker.nextNode()) texts.push(walker.currentNode)
  for (let t of texts)
    if (!t.parentElement.closest('code')) {
      let span = document.createElement('span')
      span.innerHTML = esc(t.data).replace(
        /\$([^$]+)\$|\[\[([^\]]+)\]\]|(#[\w-]+)/g,
        (_, m, l, tag) =>
          m
            ? tex(
                m
                  .replaceAll('&amp;', '&')
                  .replaceAll('&lt;', '<')
                  .replaceAll('&gt;', '>'),
              )
            : l
              ? '<a data-act="wiki:' + l + '">' + l + '</a>'
              : '<small>' + tag + '</small>',
      )
      t.replaceWith(span)
    }
  return el.innerHTML
}
const stage = $('#stage'),
  dlg = $('dialog'),
  offline = !!window.AXIOM_SNAPSHOT
let db,
  b,
  sel,
  mode = 'canvas',
  tool = 'select',
  link,
  drag,
  rev,
  vault = '',
  history = [],
  future = [],
  view = { x: 0, y: 0, z: 1 },
  models,
  saveTimer,
  saving = false,
  dirty = false,
  notice,
  agent,
  expanded = {},
  origin,
  anim = new Set()
let pref = {
  ...defaults,
  ...(!offline && JSON.parse(localStorage.axiomPrefs || '{}')),
}
delete pref.model
delete pref.endpoint
delete pref.control
let builder = null
let selection = new Set()
let graphClipboard
let simulationTime = 0
const oscillatorClock = new Map()
const tonePlayer = new TonePlayer()
const find = (id) => b.nodes.find((n) => n.id === id),
  card = (n) => $('#n' + n.id),
  selected = () => find(sel)
function toast(msg) {
  clearTimeout(notice)
  $('#toast').textContent = msg
  $('#toast').className = 'show'
  notice = setTimeout(() => ($('#toast').className = ''), 3500)
}
async function request(url, obj) {
  let res = await fetch(url, {
      headers: { 'X-Axiom': '1' },
      ...(obj ? { method: 'POST', body: JSON.stringify(obj) } : {}),
    }),
    r = await res.json()
  if (!res.ok) throw Error(r)
  return r
}
function status(msg) {
  if (builder) {
    $('footer').textContent =
      'Block editor  ·  ' +
      b.nodes.length +
      ' nodes  ·  ' +
      b.edges.length +
      ' connections  ·  Ctrl + S to save block'
    return
  }
  if ($('footer'))
    $('footer').innerHTML =
      icon('Boxes', 14) +
      b.nodes.length +
      ' nodes <i></i>' +
      icon('Cable', 14) +
      b.edges.length +
      ' connections <div class="grow"></div>' +
      icon('HardDrive', 14) +
      (offline
        ? 'Standalone copy'
        : esc(msg || (dirty || saving ? 'Saving…' : 'Saved locally')))
}
function changed() {
  if (builder) {
    builder.modified = true
    status()
    return
  }
  dirty = true
  status()
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, pref.autosave)
}
async function save() {
  if (!dirty || saving || offline) return
  saving = true
  dirty = false
  try {
    rev = await request('/save', { rev, data: db })
    saving = false
    status()
    if (dirty) save()
  } catch (e) {
    dirty = true
    saving = false
    status('Unsaved')
    toast(e.message)
  }
}
window.onbeforeunload = (e) => {
  if (!window.axiomClean()) {
    e.preventDefault()
    e.returnValue = ''
  }
}
function checkpoint() {
  history.push(JSON.stringify(builder ? b : db))
  if (history.length > pref.historyLimit) history.shift()
  future = []
}
function undo(back) {
  let from = back ? history : future
  if (!from.length) return toast('Nothing to ' + (back ? 'undo' : 'redo'))
  ;(back ? future : history).push(JSON.stringify(builder ? b : db))
  if (builder) {
    b = JSON.parse(from.pop())
    select(null)
    changed()
    render()
    return
  }
  db = JSON.parse(from.pop())
  b = db.boards.find((x) => x.id === b.id) || db.boards[0]
  changed()
  render()
}
let palette
window.axiomTheme = (p) => {
  palette = p
  apply()
}
window.axiomToast = toast
window.axiomClean = () =>
  !builder?.modified &&
  !dirty &&
  !saving &&
  !(dlg.open && dlg.dataset.editing && dlg.dataset.modified === 'true')
function apply() {
  let s = document.documentElement.style
  for (let k of ['accent', 'cursor', 'agent']) s.setProperty('--' + k, pref[k])
  for (const key of ['radius', 'pinSize', 'dotSize'])
    s.setProperty('--' + key, pref[key] + 'px')
  s.setProperty('--wireSize', pref.wireSize)
  s.setProperty('--elevation', pref.shadows ? '0 8px 22px #0002' : 'none')
  s.fontSize = pref.size + 'px'
  s.setProperty('--sidebar', pref.width + 'px')
  s.setProperty('--motion-duration', 0.25 / pref.speed + 's')
  document.body.className = [
    pref.theme === 'Light' ? 'light' : '',
    !pref.motion ? 'still' : '',
    pref.dots ? '' : 'plain',
    pref.pointer ? 'custom' : '',
  ].join(' ')
  const pointer = (c) =>
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 30" width="' +
    pref.cursorSize +
    '" height="' +
    Math.round((pref.cursorSize * 30) / 28) +
    '"><path d="M3 3L23 15 13 17 8 26Z" stroke="#14161a" stroke-width="2.7" stroke-linejoin="round" fill="' +
    c +
    '"/></svg>'
  s.setProperty(
    '--arrow',
    'url("data:image/svg+xml,' +
      encodeURIComponent(pointer(pref.cursor)) +
      '") 3 3,auto',
  )
  $('#agent').innerHTML = pointer(pref.agent) + '<b>Agent</b>'
  for (let key of ['bg', 'text', 'panel', 'card']) s.removeProperty('--' + key)
  if (pref.theme === 'Omarchy' && palette) {
    let [accent, bg, fg, light] = palette
    document.body.classList.toggle('light', light)
    for (let [k, v] of Object.entries({
      accent,
      bg,
      text: fg,
      panel: 'color-mix(in srgb,var(--bg),var(--text) 4%)',
      card: 'color-mix(in srgb,var(--bg),var(--text) 9%)',
    }))
      s.setProperty('--' + k, v)
  }
  if (!offline) localStorage.axiomPrefs = JSON.stringify(pref)
}
function beginBlock(n) {
  closePanel()
  const entry = origin || coords(stage.clientWidth / 2, stage.clientHeight / 2)
  origin = null
  builder = {
    parent: b,
    mode,
    sel,
    selection,
    view,
    history,
    future,
    n,
    entry,
    modified: !n,
  }
  history = []
  future = []
  view = { x: 0, y: 0, z: 1 }
  const graph = n
    ? structuredClone(n.graph)
    : board('New block', 'Blocks', [
        node('inlet', 0, 50, 'x', '', { value: 1 }),
        node('transform', 291, 39),
        node('outlet', 645, 46, 'result'),
      ])
  if (!n)
    graph.edges = [
      [graph.nodes[0].id, graph.nodes[1].id, 'value'],
      [graph.nodes[1].id, graph.nodes[2].id, 'value'],
    ]
  mode = 'canvas'
  open(graph)
  if (!n) $('#blockName').select()
}
function finishBlock(saveBlock) {
  const graph = b
  if (saveBlock) {
    try {
      validateBlock(graph)
    } catch (err) {
      toast(err.message)
      return
    }
  }
  const previous = builder
  builder = null
  b = previous.parent
  view = previous.view
  history = previous.history
  future = previous.future
  selection = previous.selection
  sel = previous.sel
  mode = previous.mode
  link = null
  tool = 'select'
  closePanel()
  if (saveBlock) {
    checkpoint()
    const { entry, n } = previous
    const instance = n || node('custom', entry.x - 165, entry.y - 86)
    replaceGraph(b, instance, graph)
    if (!n) {
      Object.assign(instance, dropPosition(entry, instance.w, instance.h))
      b.nodes.push(instance)
    }
    select(instance.id)
    db.blocks ??= []
    db.blocks = db.blocks.filter((item) => item.id !== graph.id)
    db.blocks.push(structuredClone(graph))
    changed()
  }
  render()
}
function builderNav() {
  $('aside').innerHTML =
    '<div class="brand">' +
    icon('Boxes', 22) +
    ' Block editor</div><div class="tree"><div class="caption">Interface</div>' +
    builderKinds
      .map(
        (k) =>
          (({
            operation: '<div class="caption">Logic & math</div>',
            oscillator: '<div class="caption">Motion</div>',
            tone: '<div class="caption">Audio</div>',
          })[k] || '') +
          btn('insert:' + k, types[k][0], types[k][1], '', 'row'),
      )
      .join('') +
    '<p class="builderHint">Input values are defaults. Connect a result to each Output. Double-click a port card to rename it.</p></div>'
  $('header').innerHTML =
    btn('exit-block', 'ArrowLeft', 'Cancel') +
    '<em></em>' +
    icon('Boxes', 19) +
    '<input id="blockName" aria-label="Block name" value="' +
    esc(b.title) +
    '"><div class="grow"></div>' +
    btn('undo', 'Undo2') +
    btn('redo', 'Redo2') +
    btn('save-block', 'Check', 'Save block', '', 'primary')
  $('#blockName').oninput = (e) => {
    b.title = e.target.value
    changed()
  }
  status()
}
function nav() {
  document.body.classList.toggle('building', !!builder)
  if (builder) return builderNav()
  let row = (x) =>
    btn(
      'open:' + x.id,
      x === db.boards[1]
        ? 'ChartSpline'
        : x.nodes.length === 1 && x.nodes[0].kind === 'note'
          ? 'FileText'
          : 'LayoutDashboard',
      x.title,
      '',
      'row ' + (x === b ? 'active' : ''),
    )
  $('aside').innerHTML =
    '<div class="brand"><svg width="29" height="29" viewBox="0 0 40 40" fill="var(--accent)"><path d="M1 35 18 4h6L8 35zm12 0 12-22 14 22h-8l-6-10-5 10z"/></svg>Axiom<div class="grow"></div>' +
    btn('sidebar', 'PanelLeft', '', 'Toggle sidebar') +
    '</div><div class="tree">' +
    btn('search', 'Search', 'Search', 'Search (Ctrl K)', 'search') +
    btn('graph', 'Network', 'Graph view', '', 'row') +
    '<div class="caption">Favorites</div>' +
    db.boards
      .filter((x) => x.star)
      .map((x) => btn('open:' + x.id, 'Star', x.title, '', 'row star'))
      .join('') +
    '<div class="caption">Vault<div class="grow"></div>' +
    btn('import', 'FileInput', '', 'Import text or CSV (Ctrl O)') +
    btn('new', 'FilePlus2', '', 'New canvas') +
    btn('folder', 'FolderPlus', '', 'New folder') +
    '</div>' +
    [...new Set([...db.boards.map((x) => x.folder), ...db.folders])]
      .map(
        (f) =>
          '<div class="folder" data-act="folderToggle:' +
          esc(f) +
          '">' +
          icon(expanded[f] ? 'ChevronRight' : 'ChevronDown', 14) +
          icon('Folder', 16) +
          esc(f) +
          '</div>' +
          (expanded[f]
            ? ''
            : '<div class="files">' +
              db.boards
                .filter((x) => x.folder === f)
                .map(row)
                .join('') +
              '</div>'),
      )
      .join('') +
    '</div><div class="sidefoot">' +
    btn('settings', 'Settings2', 'Settings', '', 'row') +
    '</div>'
  $('header').innerHTML =
    btn('sidebar', 'PanelLeft', '', 'Toggle sidebar', 'reopen') +
    '<span class="crumb">' +
    esc(b.folder) +
    '</span>' +
    icon('ChevronRight', 14) +
    btn('rename', '', b.title, 'Rename or move', 'name') +
    btn('star', 'Star', '', 'Favorite', b.star ? 'gold' : '') +
    '<div class="grow"></div><div class="modes">' +
    ['canvas', 'page', 'source']
      .map((m, i) =>
        btn(
          'mode:' + m,
          ['LayoutDashboard', 'BookOpen', 'CodeXml'][i],
          '',
          ['Canvas', 'Page', 'Plain text'][i],
          mode === m ? 'chosen' : '',
        ),
      )
      .join('') +
    '</div>' +
    btn('undo', 'Undo2', '', 'Undo') +
    btn('redo', 'Redo2', '', 'Redo') +
    '<em></em>' +
    btn('export', 'Download', 'Export', '', 'outline') +
    btn('add', 'Plus', 'Add node', '', 'primary')
  status()
}
function bounds(nodes = b.nodes) {
  if (!nodes.length) return { x: 0, y: 0, w: 500, h: 400 }
  let x = Math.min(...nodes.map((n) => n.x)),
    y = Math.min(...nodes.map((n) => n.y))
  return {
    x,
    y,
    w: Math.max(...nodes.map((n) => n.x + n.w)) - x,
    h: Math.max(...nodes.map((n) => n.y + n.h)) - y,
  }
}
function fit(nodes = b.nodes) {
  let r = bounds(nodes),
    w = stage.clientWidth,
    h = stage.clientHeight
  view.z = Math.min(1.22, (w - pref.fitMargin * 2) / r.w, (h - 148) / r.h)
  view.z = Math.max(0.08, view.z)
  view.x = w / 2 - (r.x + r.w / 2) * view.z
  view.y = (h - 48) / 2 - (r.y + r.h / 2) * view.z
  transform()
}
function transform() {
  if (!$('#world')) return
  let { x, y, z } = view
  $('#world').style.transform =
    'translate(' + x + 'px,' + y + 'px) scale(' + z + ')'
  let step = Math.max(1, pref.grid * z)
  while (step < pref.density) step *= 2
  stage.style.backgroundSize = step + 'px ' + step + 'px'
  stage.style.backgroundPosition = x - step / 2 + 'px ' + (y - step / 2) + 'px'
  $('#percent').textContent = Math.round(z * 100) + '%'
  minimap()
}
function minimap() {
  if (!$('#map')) return
  let r = bounds(),
    { x, y, z } = view
  $('#map').innerHTML =
    '<svg width="100%" height="100%" viewBox="' +
    [r.x - 90, r.y - 78, r.w + 180, r.h + 156].join(' ') +
    '">' +
    b.nodes
      .map(
        (n) =>
          '<rect x="' +
          n.x +
          '" y="' +
          n.y +
          '" width="' +
          n.w +
          '" height="' +
          n.h +
          '" rx="18" fill="' +
          hue(n) +
          '" opacity=".46"/>',
      )
      .join('') +
    '<rect x="' +
    -x / z +
    '" y="' +
    -y / z +
    '" width="' +
    stage.clientWidth / z +
    '" height="' +
    stage.clientHeight / z +
    '" stroke="var(--muted)" fill="none" stroke-width="9"/></svg>'
}
const colors = pinPalette
function nextColor() {
  const counts = colors.map(
    (c) => b.nodes.filter((n) => n.kind === 'variable' && n.color === c).length,
  )
  return colors[counts.indexOf(Math.min(...counts))]
}
const slotLabel = (s) => s.label ?? s.name + (s.call ? '(x)' : '')
function tint(n) {
  const edge = b.edges.find((e) => e[0] === n.id && e[2])
  return edge && find(edge[1])?.pinColors?.[edge[2]]
}
const hue = (n) => tint(n) || n.color
const displayValue = (m, call = false, outputId) => {
  const model = models.get(m.id),
    r = outputId ? model.outputs?.get(outputId) : model
  return r?.error
    ? '!'
    : call
      ? (m.symbol || 'f') + '(x)'
      : Number.isFinite(r?.val)
        ? r.boolean
          ? r.val
            ? 'True'
            : 'False'
          : String(+r.val.toFixed(pref.precision))
        : '—'
}
function curves(n, r) {
  const color = tint(n)
  if (!color) return r.series
  const used = [color]
  const distinct = (next) =>
    used.every(
      (previous) =>
        Math.hypot(
          ...[1, 3, 5].map(
            (i) =>
              parseInt(next.slice(i, i + 2), 16) -
              parseInt(previous.slice(i, i + 2), 16),
          ),
        ) > 56,
    )
  const palette = [r.series[r.selected].color, ...colors]
  return r.series.map((line, i) => {
    if (i === r.selected) return { ...line, color }
    const next = distinct(line.color)
      ? line.color
      : palette.find(distinct) || line.color
    used.push(next)
    return { ...line, color: next }
  })
}
function sample(n, r) {
  if (n.kind === 'physics')
    return (
      (metrics.physics[n.metric || 'angle'] || 'Angle') +
      ' · ' +
      displayValue(n)
    )
  if (r.implicit) return 'Implicit'
  return (
    (r.series.length > 1 ? '#' + (r.selected + 1) + ' · ' : '') +
    (n.kind === 'surface'
      ? 'z(' + (n.sampleX ?? 0) + ', ' + (n.sampleY ?? 0)
      : 'y(' + (n.sampleX ?? 0)) +
    ') = ' +
    displayValue(n)
  )
}
function slotBar(n, r) {
  if (!r.slots.length) return ''
  return (
    '<div class="slots">' +
    r.slots
      .map((s, i) => {
        const m = s.source,
          color = s.color,
          value = m ? displayValue(m, s.call, s.edge?.[6]) : ''
        let hint = m
          ? slotLabel(s) +
            ' ← ' +
            m.title +
            ' · ' +
            value +
            ' · Click to change or drag to reassign'
          : 'Connect ' +
            slotLabel(s) +
            ' · Click to choose or drag to a ' +
            (s.call ? 'function' : 'source')
        return (
          '<button type="button" class="socket ' +
          (m ? 'filled' : 'empty') +
          '" style="--pin:' +
          color +
          '" data-slot="' +
          esc(s.name) +
          '" title="' +
          esc(hint) +
          '"><i></i>' +
          esc(slotLabel(s)) +
          '<span>' +
          (m
            ? !pref.values
              ? ''
              : s.call
                ? '← ' + esc(m.title)
                : '= ' + esc(value)
            : s.portId
              ? ' · ' +
                esc(ports(n, 'inlet').find((p) => p.id === s.portId)?.value)
              : '+') +
          '</span></button>'
        )
      })
      .join('') +
    '</div>'
  )
}
function makeSliders(n, names, transaction = null) {
  const slots = slotsFor(b, n).filter((s) => !s.call && names.includes(s.name))
  if (!slots.length) return
  if (!transaction) checkpoint()
  let x = n.x - 292,
    y = n.y + (n.h - slots.length * 166 + 20) / 2
  // Keep the group together, leaving user-positioned nodes untouched.
  const height = slots.length * 166 - 20
  while (
    b.nodes.some(
      (m) =>
        x < m.x + m.w + 16 &&
        x + 234 > m.x &&
        y < m.y + m.h + 16 &&
        y + height + 16 > m.y,
    )
  )
    x -= 292
  for (let s of slots) {
    const m = node('variable', x, y, s.name, s.name, {
      color:
        n.pinColors?.[s.name] ||
        transaction?.styleColor.get(s.name) ||
        nextColor(),
      min: -5,
    })
    if (transaction) sliderValue(m, transaction.drafts.get(s.name))
    if (n.kind === 'wait' && s.name === 'seconds') {
      m.title = 'Delay (s)'
      m.min = 0
      m.step = 0.01
      if (n.seconds > 0) sliderValue(m, n.seconds)
      else m.value = 0
      m.max = Math.min(maxWaitSeconds, Math.max(5, Math.ceil(n.seconds * 2)))
    }
    b.nodes.push(m)
    b.edges = b.edges.filter((e) => e !== s.edge)
    b.edges.push([m.id, n.id, s.name])
    y += 166
  }
  if (transaction) return
  changed()
  render(true)
}
function picker(n, name) {
  const slots = slotsFor(b, n),
    s = slots.find((t) => t.name === name)
  if (!s) return
  let candidates = b.nodes.filter(
    (m) =>
      m !== n &&
      m.kind !== 'outlet' &&
      compatible(m, s) &&
      (m !== s.source || m.kind === 'custom'),
  )
  let missing = slots.filter((t) => !t.source && !t.call)
  popup(
    'Input ' + slotLabel(s) + ' · ' + n.title,
    '<div class="bindings">' +
      (s.source
        ? '<p>Connected to ' +
          esc(s.source.title) +
          ' · ' +
          esc(displayValue(s.source, s.call, s.edge?.[6])) +
          '</p>' +
          btn('unbind', 'Unlink', 'Disconnect')
        : '') +
      (s.call
        ? ''
        : btn('fresh', 'Plus', 'Create slider for ' + name, '', 'primary')) +
      (missing.length > 1 && !s.source
        ? btn(
            'all-sliders',
            'SlidersHorizontal',
            'Create all ' + missing.length + ' missing sliders',
          )
        : '') +
      (!s.call
        ? '<small>Choose the equation and sample point in the source graph’s Numeric output settings.</small>'
        : '') +
      (candidates.length
        ? '<h3>Use an existing ' + (s.call ? 'function' : 'output') + '</h3>'
        : s.call
          ? '<p>Add a function node, then connect it here.</p>'
          : '') +
      candidates
        .map(
          (m) =>
            '<button type="button" data-source="' +
            m.id +
            '" style="--pin:' +
            m.color +
            '"><i></i>' +
            esc(m.title) +
            '<span class="grow"></span>' +
            esc(displayValue(m, s.call, s.edge?.[6])) +
            '</button>',
        )
        .join('') +
      '</div>',
  )
  $('.bindings', dlg).onclick = (e) => {
    let el = e.target.closest('button')
    if (!el) return
    e.stopPropagation()
    closePanel()
    if (el.dataset.source) connect(el.dataset.source, n.id, name)
    else if (el.dataset.act === 'unbind') unlink(b.edges.indexOf(s.edge))
    else
      makeSliders(
        n,
        el.dataset.act === 'fresh' ? [name] : missing.map((t) => t.name),
      )
  }
}
function unlink(i) {
  if (!b.edges[i]) return
  checkpoint()
  b.edges.splice(i, 1)
  changed()
  render()
}
function connect(
  from,
  to,
  key = null,
  old = null,
  anchors = [],
  interactive = true,
  outputId = null,
) {
  let a = find(from),
    c = find(to)
  if (!a || !c || a === c || a.kind === 'outlet' || c.kind === 'inlet')
    return false
  if (a.kind === 'custom') {
    if (!outputId && old?.[0] === from) outputId = old[6]
    const outputs = ports(a, 'outlet')
    if (!outputId && outputs.length > 1) {
      if (!interactive) throw Error('Choose output by name or id')
      popup(
        'Output from ' + a.title,
        '<div class="bindings">' +
          outputs
            .map(
              (p) =>
                '<button type="button" data-pick-output="' +
                p.id +
                '">' +
                esc(p.title) +
                '<span class="grow"></span>' +
                displayValue(a, false, p.id) +
                '</button>',
            )
            .join('') +
          '</div>',
      )
      $('.bindings', dlg).onclick = (e) => {
        const id = e.target.closest('button')?.dataset.pickOutput
        if (!id) return
        e.stopPropagation()
        closePanel()
        connect(from, to, key, old, anchors, true, id)
      }
      return true
    }
    outputId = outputs.find(
      (p) => !outputId || p.id === outputId || p.title === outputId,
    )?.id
    if (!outputId) return false
  } else outputId = null
  let slots = slotsFor(b, c),
    choices = slots.filter((s) => compatible(a, s))
  if (key && !choices.some((s) => s.name === key)) return false
  if (!key && choices.length) {
    let available = choices.filter((s) => !s.edge || s.edge === old)
    key = available.find((s) => s.name === outputName(a))?.name
    if (!key && available.length === 1) key = available[0].name
    if (!key) {
      if (!interactive)
        throw Error('Specify input: ' + choices.map((s) => s.name).join(', '))
      popup(
        'Connect ' + a.title + ' to ' + c.title,
        '<div class="bindings">' +
          choices
            .map(
              (s) =>
                '<button type="button" data-key="' +
                esc(s.name) +
                '" style="--pin:' +
                s.color +
                '"><i></i>' +
                esc(slotLabel(s)) +
                '<span class="grow"></span>' +
                esc(s.source ? 'Replace ' + s.source.title : 'Available') +
                '</button>',
            )
            .join('') +
          '</div>',
      )
      $('.bindings', dlg).onclick = (e) => {
        let el = e.target.closest('[data-key]')
        if (!el) return
        closePanel()
        connect(from, to, el.dataset.key, old, anchors, true, outputId)
      }
      return true
    }
  }
  if (
    !key &&
    expression(c) != null &&
    outputName(a) != null &&
    a.kind !== 'function' &&
    c.kind !== 'variable'
  ) {
    toast('Add a variable name to the expression first')
    return false
  }
  let replaced = key ? slots.find((s) => s.name === key)?.edge : null
  if (
    !key &&
    b.edges.some((e) => e !== old && e[0] === from && e[1] === to && !e[2])
  )
    return false
  let edge = [from, to, key, ...anchors]
  if (old?.[5]) edge[5] = old[5]
  if (outputId) edge[6] = outputId
  if (
    key &&
    !(c.kind === 'wait' && key === 'seconds') &&
    instantCycle(b, from, to, [old, replaced])
  ) {
    const message = 'Feedback needs a Wait with a positive delay'
    if (!interactive) throw Error(message)
    toast(message)
    return false
  }
  checkpoint()
  let index = old ? b.edges.indexOf(old) : b.edges.length
  b.edges = b.edges.filter((e) => e !== old && e !== replaced)
  b.edges.splice(index, 0, edge)
  changed()
  render()
  return true
}
function curve(x, y, u, v) {
  let d = Math.max(36, Math.abs(x - u) * 0.48)
  return (
    'M' +
    x +
    ' ' +
    y +
    ' C' +
    (x + d) +
    ' ' +
    y +
    ' ' +
    (u - d) +
    ' ' +
    v +
    ' ' +
    u +
    ' ' +
    v
  )
}
function anchor(n, pt) {
  const [side, t] = pt
  return [
    n.x + n.w * (side === 'left' ? 0 : side === 'right' ? 1 : t),
    n.y + n.h * (side === 'top' ? 0 : side === 'bottom' ? 1 : t),
  ]
}
function nearest(n, p) {
  let x = p.x - n.x,
    y = p.y - n.y,
    ds = [Math.abs(x), Math.abs(n.w - x), Math.abs(y), Math.abs(n.h - y)]
  let side = ds.indexOf(Math.min(...ds))
  return [
    ['left', 'right', 'top', 'bottom'][side],
    Math.max(0.08, Math.min(0.92, side < 2 ? y / n.h : x / n.w)),
  ]
}
// Choose facing sides based on the free space between the two cards.
function automatic(a, c) {
  const dx = c.x + c.w / 2 - a.x - a.w / 2,
    dy = c.y + c.h / 2 - a.y - a.h / 2
  if (Math.abs(dy) - (a.h + c.h) / 2 > Math.abs(dx) - (a.w + c.w) / 2)
    return dy > 0 ? ['bottom', 'top'] : ['top', 'bottom']
  return dx > 0 ? ['right', 'left'] : ['left', 'right']
}
function layout() {
  let groups = new Map(),
    positions = b.edges.map((edge) => {
      const a = find(edge[0]),
        c = find(edge[1]),
        sides = automatic(a, c)
      return [a, c].map((n, j) => {
        const slots =
            !j && edge[6] ? ports(n, 'outlet') : models.get(n.id).slots,
          idx =
            j && edge[2]
              ? slots.findIndex((s) => s.edge === edge)
              : !j && edge[6]
                ? slots.findIndex((s) => s.id === edge[6])
                : -1
        const side =
            edge[3 + j]?.[0] || (idx >= 0 ? (j ? 'left' : 'right') : sides[j]),
          other = j ? a : c,
          vertical = ['left', 'right'].includes(side)
        const marker = {
          n,
          side,
          order: vertical ? other.y + other.h / 2 : other.x + other.w / 2,
          pos:
            edge[3 + j]?.[1] ??
            (idx >= 0 ? (idx + 1) / (slots.length + 1) : undefined),
        }
        const key = n.id + side
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(marker)
        return marker
      })
    })
  for (let group of groups.values()) {
    group.sort((l, r) => l.order - r.order)
    const used = group.filter((m) => m.pos != null).map((m) => m.pos)
    group.forEach((m, i) => {
      if (m.pos != null) return
      const span = ['left', 'right'].includes(m.side) ? m.n.h : m.n.w
      let t = (i + 1) / (group.length + 1)
      if (used.some((pos) => Math.abs(pos - t) * span < 20)) {
        const stops = [0, ...used, 1].sort((a, b) => a - b)
        let gap = 0
        for (let j = 1; j < stops.length; j++)
          if (stops[j] - stops[j - 1] > gap) {
            gap = stops[j] - stops[j - 1]
            t = stops[j] - gap / 2
          }
      }
      m.pos = t
      used.push(t)
    })
  }
  return positions.map((pair) =>
    pair.map((m) => ({ side: m.side, point: anchor(m.n, [m.side, m.pos]) })),
  )
}
function ends(pair, index, bends = b.edges[index][5]) {
  let [
    {
      point: [x, y],
      side: p,
    },
    {
      point: [u, v],
      side: q,
    },
  ] = pair
  const dirs = { left: [-1, 0], right: [1, 0], bottom: [0, 1], top: [0, -1] }
  function ctrl(x, y, side, u0, v0) {
    const [dx, dy] = dirs[side],
      d = Math.max(12, Math.min(180, Math.abs(dx ? x - u0 : y - v0) * 0.48))
    return [x + dx * d, y + dy * d]
  }
  const first = ctrl(x, y, p, u, v),
    last = ctrl(u, v, q, x, y)
  const d =
    'M' +
    [x, y] +
    (pref.wire === 'Straight'
      ? ' L' + [u, v]
      : pref.wire === 'Elbow'
        ? p === 'top' || p === 'bottom'
          ? ' V' + (y + v) / 2 + ' H' + u + ' V' + v
          : ' H' + (x + u) / 2 + ' V' + v
        : ' C' + first + ' ' + last + ' ' + [u, v])
  let edge = b.edges[index].slice(0, 5)
  edge[5] = bends
  return { x, y, u, v, pair, ...route(pair, edge, b.nodes, pref.wire, d) }
}
function wireTitle(edge) {
  const [from, to, key] = edge
  return (
    find(from).title +
    (edge[6] ? ' · ' + outputFor(find(from), edge[6])?.title : '') +
    ' → ' +
    find(to).title +
    (key
      ? ' · ' +
        key +
        ' = ' +
        displayValue(
          find(from),
          models.get(to)?.slots.find((s) => s.name === key)?.call,
          edge[6],
        )
      : '')
  )
}
let paths = []
function wires() {
  paths = layout().map((pair, i) => ends(pair, i))
  $$('.handle').forEach((el) => el.remove())
  for (const n of b.nodes) {
    const slots = models.get(n.id).slots
    slots.forEach((s, i) => {
      if (s.source) return
      const el = document.createElement('div')
      el.className = 'handle vacant' + (pref.pinLabels ? ' labeled' : '')
      el.dataset.socket = s.name
      el.title = 'Connect ' + slotLabel(s)
      el.style.cssText =
        '--pin:' +
        s.color +
        ';left:-1px;top:' +
        ((n.h * (i + 1)) / (slots.length + 1) - 1) +
        'px'
      card(n).append(el)
    })
  }
  $('#wires').innerHTML = b.edges
    .map((edge, i) => {
      const a = find(edge[0]),
        c = find(edge[1]),
        { x, y, u, v, d } = paths[i],
        color =
          c.pinColors?.[edge[2]] || (c.kind === 'note' ? c.color : a.color)
      ;[
        [x, y, a],
        [u, v, c],
      ].forEach(([x, y, n], j) => {
        const el = document.createElement('div')
        el.className = 'handle'
        el.dataset.edge = i
        el.dataset.end = j
        el.title = wireTitle(edge) + ' · Drag to move or reconnect'
        el.style.cssText =
          '--pin:' +
          color +
          ';left:' +
          (x - n.x - 1) +
          'px;top:' +
          (y - n.y - 1) +
          'px'
        card(n).append(el)
      })
      return (
        '<g data-edge="' +
        i +
        '" style="color:' +
        color +
        '"><title>' +
        esc(wireTitle(edge)) +
        ' · Shift-drag to bend, pull away to remove or right-click</title><path class="hit" d="' +
        d +
        '" stroke="transparent" stroke-width="16"/><path class="strand" d="' +
        d +
        '" stroke="currentColor" stroke-opacity=".84" stroke-width="2.25" ' +
        (c.kind === 'note' ? 'stroke-dasharray="5 6"' : '') +
        '/>' +
        paths[i].pins
          .map(
            ([x, y], j) =>
              '<circle class="bend" data-bend="' +
              j +
              '" cx="' +
              x +
              '" cy="' +
              y +
              '" r="5" stroke="currentColor" stroke-width="2" fill="var(--card)"/>',
          )
          .join('') +
        '</g>'
      )
    })
    .join('')
  minimap()
}
function wirePoint(e) {
  const r = stage.getBoundingClientRect()
  return coords(e.clientX - r.left, e.clientY - r.top)
}
function targetAt(e) {
  let p = wirePoint(e),
    elements = document.elementsFromPoint(e.clientX, e.clientY)
  let el = elements.find((t) => t.matches('article')),
    slot = elements.find((t) =>
      t.matches('[data-slot],[data-socket],[data-end="1"]'),
    )
  let n = find(el?.dataset.id)
  if (!n)
    n = b.nodes.findLast(
      (m) =>
        p.x >= m.x - 9 &&
        p.x <= m.x + m.w + 9 &&
        p.y >= m.y - 9 &&
        p.y <= m.y + m.h + 9,
    )
  return {
    n,
    p,
    slot:
      slot && slot.closest('article') === el
        ? slot.dataset.slot ||
          slot.dataset.socket ||
          b.edges[slot.dataset.edge]?.[2]
        : null,
  }
}
function startWire(e, edge, end, n, slot) {
  clearTrace()
  e.preventDefault()
  let index = b.edges.indexOf(edge)
  const port = e.target.closest('.port,[data-output]')
  let r = port?.getBoundingClientRect()
  let src = r
    ? wirePoint({
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
      })
    : wirePoint(e)
  drag = {
    type: 'wire',
    outputId: port?.dataset.output || edge?.[6],
    bend: end === 2 && (e.shiftKey || e.target.hasAttribute('data-bend')),
    pin: e.target.dataset.bend,
    x: e.clientX,
    y: e.clientY,
    id: e.pointerId,
    index,
    edge,
    end,
    n,
    slot,
    src,
  }
  stage.setPointerCapture(e.pointerId)
}
function previewWire(e) {
  let { edge, index, end, x, y, src } = drag
  if (!drag.started && Math.hypot(e.clientX - x, e.clientY - y) < 5) return
  drag.started = true
  const { n, p } = targetAt(e),
    wire = $('#wire')
  $$('.drop').forEach((t) => t.classList.remove('drop'))
  let point = paths[index]
  if (edge)
    $$('[data-edge="' + index + '"]').forEach((t) => t.classList.add('ghost'))
  let path,
    remove = false
  if (drag.bend) {
    let pins = [...(edge[5] || [])]
    if (drag.pin != null) pins[+drag.pin] = [p.x, p.y]
    else {
      const stops = [[point.x, point.y], ...pins, [point.u, point.v]]
      let best = Infinity,
        idx = 0
      for (let i = 1; i < stops.length; i++) {
        let [a, c] = stops[i - 1],
          [d, f] = stops[i]
        let cost =
          Math.hypot(src.x - a, src.y - c) +
          Math.hypot(src.x - d, src.y - f) -
          Math.hypot(a - d, c - f)
        if (cost < best) {
          idx = i - 1
          best = cost
        }
      }
      pins.splice(idx, 0, [p.x, p.y])
    }
    const preview = ends(point.pair, index, pins)
    path = preview.d
    drag.newPins = preview.pins
  } else if (end === 2) {
    remove = Math.hypot(e.clientX - x, e.clientY - y) > pref.pull
    path =
      'M' +
      [point.x, point.y] +
      ' Q' +
      [2 * p.x - (point.x + point.u) / 2, 2 * p.y - (point.y + point.v) / 2] +
      ' ' +
      [point.u, point.v]
  } else {
    if (n) card(n).classList.add('drop')
    let base = edge ? (end === 0 ? { x: point.u, y: point.v } : point) : src
    path =
      end === 0
        ? curve(p.x, p.y, base.x, base.y)
        : curve(base.x, base.y, p.x, p.y)
  }
  wire.setAttribute('d', path)
  wire.style.stroke = remove ? '#ff858b' : 'var(--accent)'
  let tip = $('#wiretip')
  tip.style.left = e.clientX + 15 + 'px'
  tip.style.top = e.clientY + 16 + 'px'
  tip.textContent = drag.bend
    ? 'Release to set bend'
    : remove
      ? 'Release to disconnect'
      : end === 2
        ? 'Pull away to disconnect'
        : n
          ? n.title
          : 'Release to add a connected node'
  tip.hidden = false
}
function cancelWire() {
  if (drag?.type !== 'wire') return
  let id = drag.id
  drag = null
  if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id)
  $('#wire')?.removeAttribute('d')
  $('#wiretip').hidden = true
  $$('.drop,.ghost').forEach((t) => t.classList.remove('drop', 'ghost'))
}
// Find a nearby open patch without moving the board or hiding the new node offscreen.
function dropPosition(p, w, h) {
  const start = coords(12, 12),
    limit = coords(stage.clientWidth - 12, stage.clientHeight - 12)
  const positions = []
  for (const dx of [0, -0.5, 0.5, -1, 1])
    for (const dy of [0, -0.5, 0.5, -1, 1]) {
      const x = Math.max(start.x, Math.min(limit.x - w, p.x + (dx - 0.5) * w))
      const y = Math.max(start.y, Math.min(limit.y - h, p.y + (dy - 0.5) * h))
      const overlap = b.nodes.reduce(
        (area, m) =>
          area +
          Math.max(0, Math.min(m.x + m.w + 20, x + w) - Math.max(x, m.x - 20)) *
            Math.max(
              0,
              Math.min(m.y + m.h + 20, y + h) - Math.max(y, m.y - 20),
            ),
        0,
      )
      positions.push({
        x,
        y,
        score: overlap * 16 + Math.hypot(x + w / 2 - p.x, y + h / 2 - p.y) ** 2,
      })
    }
  return positions.sort((a, b) => a.score - b.score)[0]
}
function wireChoices(e, { edge, end, n, slot, p, index, preview, outputId }) {
  const incoming = end === 0
  const fixed = edge ? find(edge[1 - end]) : n
  const key = incoming ? edge?.[2] || slot : null
  const input = key && slotsFor(b, fixed).find((s) => s.name === key)
  const templates = []
  function offer(kind, label, text, binding, extra = {}) {
    templates.push({ kind, label, text, binding, extra })
  }
  if (builder && !incoming) offer('outlet', 'Block output', undefined, 'value')
  if (incoming) {
    if (!input?.call) {
      if (builder) offer('inlet', 'Block input', undefined, key)
      offer('condition', 'If / Else', undefined, key)
      offer('bool', 'Boolean', undefined, key)
      offer('boolean', 'Boolean gate', undefined, key)
      offer('transform', 'Math function', undefined, key)
      offer('variable', 'Variable', key || undefined, key)
      offer('physics', 'Pendulum', '2', key)
      offer('oscillator', 'Oscillator', undefined, key)
      offer('operation', 'Arithmetic', undefined, key)
      offer('table', 'Table cell', undefined, key)
    }
    offer(
      'function',
      input?.call ? 'Function' : 'Function value',
      'sin(x)',
      key,
      { sampleX: 1 },
    )
    offer(
      'surface',
      input?.call ? '3D surface' : 'Surface value',
      'x^2+y^2',
      key,
      { sampleX: 1, sampleY: 1 },
    )
  } else {
    if (isPlot(fixed) && !models.get(fixed.id)?.implicit) {
      offer('function', 'Transform function', '2*f(x)', 'f')
      offer('surface', 'Radial surface', 'f(sqrt(x^2+y^2))', 'f')
    }
    if (fixed.kind === 'table') {
      offer('chart', 'Chart from table', undefined, null)
      offer('timeline', 'Timeline from table', undefined, null)
    }
    if (
      Number.isFinite(models.get(fixed.id)?.val) &&
      !models.get(fixed.id).error
    ) {
      offer('condition', 'If / Else', undefined, 'A')
      offer('boolean', 'Boolean gate', undefined, 'A')
      offer('wait', 'Wait', undefined, 'value')
      if (!builder) offer('led', 'RGB LED', undefined, 'R')
      offer('tone', 'Tone (play input)', undefined, 'play')
      offer('transform', 'Math function', undefined, 'value')
      offer('operation', 'Arithmetic', undefined, 'A')
      offer('function', 'Function', 'gain*sin(x)', 'gain')
      offer('oscillator', 'Oscillator speed', undefined, 'speed')
      offer('variable', 'Computed variable', undefined, 'input', {
        formula: 'input',
      })
      offer('physics', 'Pendulum length', 'max(0.01, abs(length))', 'length')
      offer('note', 'Live value', 'Value · {{value}}', 'value')
      offer('chart', 'Chart', 'Value,{{value}}', 'value')
    }
    offer('note', 'Markdown note', undefined, null)
    offer('block', 'Flow block', undefined, null)
    offer('decision', 'Decision', undefined, null)
  }
  if (builder)
    for (let j = templates.length - 1; j >= 0; j--)
      if (!builderKinds.includes(templates[j].kind)) templates.splice(j, 1)
  hideMenu()
  if (preview) $('#wire').setAttribute('d', preview)
  if (edge)
    $$('[data-edge="' + index + '"]').forEach((t) => t.classList.add('ghost'))
  menu.scrollTop = 0
  menu.innerHTML =
    '<strong>' +
    esc(
      incoming
        ? 'Source for ' + (key || fixed.title)
        : 'Connect from ' + fixed.title,
    ) +
    '</strong>' +
    templates
      .map(
        ({ kind, label }, i) =>
          '<button data-choice="' +
          i +
          '" data-kind="' +
          kind +
          '">' +
          icon(types[kind][0]) +
          esc(label) +
          '</button>',
      )
      .join('') +
    (edge ? btn('disconnect', 'Unlink', 'Disconnect') : '')
  menu.hidden = false
  menu.style.left =
    Math.min(e.clientX, innerWidth - menu.offsetWidth - 8) + 'px'
  menu.style.top =
    Math.max(8, Math.min(e.clientY, innerHeight - menu.offsetHeight - 8)) + 'px'
  menu.onclick = (ev) => {
    ev.stopPropagation()
    const button = ev.target.closest('button')
    if (!button) return
    hideMenu()
    if (button.dataset.act === 'disconnect') return unlink(index)
    const { kind, text, binding, extra } = templates[button.dataset.choice]
    const [, , , , w, h] = types[kind]
    const { x, y } = dropPosition(p, w, h)
    const made = add(
      kind,
      x,
      y,
      { text, title: incoming && kind === 'variable' ? key : undefined },
      (created) => {
        Object.assign(created, extra)
        const next = incoming
          ? [created.id, fixed.id, binding]
          : [fixed.id, created.id, binding]
        if (!incoming && outputId) next[6] = outputId
        if (edge) {
          next[4 - end] = edge[4 - end] || null
          if (edge[5]) next[5] = edge[5]
          b.edges[index] = next
        } else {
          if (input?.edge)
            b.edges = b.edges.filter((other) => other !== input.edge)
          b.edges.push(next)
        }
      },
    )
    if (['inlet', 'outlet'].includes(kind)) edit(made)
  }
}
function finishWire(e) {
  const preview = $('#wire')?.getAttribute('d')
  let { started, edge, index, end, x, y, n, slot, newPins, outputId } = drag
  cancelWire()
  if (!started) {
    if (slot) picker(n, slot)
    return
  }
  if (newPins) {
    checkpoint()
    edge[5] = newPins
    changed()
    wires()
    return
  }
  if (end === 2) {
    if (Math.hypot(e.clientX - x, e.clientY - y) > pref.pull) unlink(index)
    return
  }
  let { n: target, p, slot: key } = targetAt(e)
  if (!target) {
    if (stage.contains(document.elementFromPoint(e.clientX, e.clientY)))
      wireChoices(e, { edge, end, n, slot, p, index, preview, outputId })
    return
  }
  if (!edge) {
    const dropped = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest('[data-output]')?.dataset.output
    if (slot) connect(target.id, n.id, slot, null, [], true, dropped)
    else connect(n.id, target.id, key, null, [], true, outputId)
    return
  }
  const ids = edge.slice(0, 2),
    same = target.id === ids[end]
  ids[end] = target.id
  if (ids[0] === ids[1]) return
  const anchors = [edge[3] || null, edge[4] || null]
  anchors[end] = same && !key ? nearest(target, p) : null
  if (same && !key) {
    checkpoint()
    edge[3 + end] = anchors[end]
    changed()
    wires()
    return
  }
  const binding = end === 0 ? edge[2] : key
  if (
    !connect(
      ...ids,
      binding,
      edge,
      anchors,
      true,
      end === 0
        ? document
            .elementFromPoint(e.clientX, e.clientY)
            ?.closest('[data-output]')?.dataset.output
        : outputId,
    )
  )
    toast('Choose a compatible input or node')
}
const menu = document.createElement('div'),
  tip = document.createElement('div')
menu.id = 'connectionMenu'
tip.id = 'wiretip'
menu.hidden = tip.hidden = true
document.body.append(menu, tip)
function hideMenu() {
  if (!menu.hidden) {
    $('#wire')?.removeAttribute('d')
    $$('.ghost').forEach((t) => t.classList.remove('ghost'))
  }
  menu.hidden = true
  menu.scrollTop = 0
  delete menu.dataset.index
  $$('.markedWire').forEach((el) => el.classList.remove('markedWire'))
}
function nodeMenu(e, n) {
  hideMenu()
  if (!selection.has(n.id)) select(n.id)
  menu.innerHTML =
    btn('edit', 'Pencil', 'Edit') +
    (['function', 'surface'].includes(n.kind)
      ? btn('homeplot', 'Scan', 'Reset graph view')
      : '') +
    btn('clipboard-copy', 'Copy', 'Copy') +
    btn('clipboard-cut', 'Scissors', 'Cut') +
    (graphClipboard ? btn('clipboard-paste', 'ClipboardPaste', 'Paste') : '') +
    btn('copy', 'CopyPlus', 'Duplicate') +
    btn('file', 'FileDown', 'Export text') +
    btn('delete', 'Trash2', 'Remove')
  menu.hidden = false
  menu.style.left =
    Math.min(e.clientX, innerWidth - menu.offsetWidth - 8) + 'px'
  menu.style.top =
    Math.min(e.clientY, innerHeight - menu.offsetHeight - 8) + 'px'
  menu.onclick = (ev) => {
    ev.stopPropagation()
    let a = ev.target.closest('button')?.dataset.act
    if (!a) return
    hideMenu()
    action(a, n, ev)
  }
}
function wireMenu(e, i) {
  hideMenu()
  const edge = b.edges[i]
  $$('[data-edge="' + i + '"]').forEach((el) => el.classList.add('markedWire'))
  menu.innerHTML =
    '<strong>' +
    esc(wireTitle(edge)) +
    '</strong>' +
    (models.get(edge[1]).slots.some((slot) => slot.edge === edge && !slot.call)
      ? btn('insert-operation', 'Calculator', 'Insert arithmetic') +
        btn('insert-wait', 'Timer', 'Insert wait')
      : '') +
    (edge[5]?.length ? btn('clear-bends', 'Spline', 'Clear bends') : '') +
    btn('auto-route', 'Route', 'Reset positions') +
    btn('cut-wire', 'Trash2', 'Delete connection')
  menu.hidden = false
  menu.style.left =
    Math.min(e.clientX, innerWidth - menu.offsetWidth - 8) + 'px'
  menu.style.top =
    Math.min(e.clientY, innerHeight - menu.offsetHeight - 8) + 'px'
  menu.onclick = (ev) => {
    ev.stopPropagation()
    let a = ev.target.closest('button')?.dataset.act
    if (!a) return
    hideMenu()
    if (a === 'insert-operation' || a === 'insert-wait') {
      const kind = a === 'insert-wait' ? 'wait' : 'operation'
      const input = kind === 'wait' ? 'value' : 'A'
      const [, , , , w, h] = types[kind]
      const { x, y } = dropPosition(wirePoint(e), w, h)
      const created = add(kind, x, y, {}, (op) => {
        // Keep the external anchors and named destination. Reroute both new segments.
        op.pinColors = { [input]: find(edge[1]).pinColors[edge[2]] }
        b.edges.splice(
          i,
          1,
          [edge[0], op.id, input, edge[3] || null, null, null, edge[6] || null],
          [op.id, edge[1], edge[2], null, edge[4] || null],
        )
      })
      const field = $(
        kind === 'wait' ? '[data-operand=seconds]' : '[data-operand=B]',
        card(created),
      )
      field?.focus({ preventScroll: true })
      field?.select()
      return
    }
    if (a === 'cut-wire') unlink(i)
    else {
      checkpoint()
      if (edge[6]) {
        edge[5] = null
        if (a !== 'clear-bends') edge[3] = edge[4] = null
      } else edge.splice(a === 'clear-bends' ? 5 : 3)
      changed()
      wires()
    }
  }
  menu.dataset.index = i
}
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!menu.contains(e.target)) hideMenu()
  },
  true,
)
function cancelMarquee() {
  if (drag?.type !== 'marquee') return
  setSelection(drag.base)
  drag.box.remove()
  drag = null
}
stage.onpointercancel = () => {
  cancelWire()
  cancelMarquee()
}
stage.onlostpointercapture = cancelWire
window.addEventListener('blur', () => {
  cancelWire()
  cancelMarquee()
  hideMenu()
})
function operationSelect(n, attrs) {
  return (
    '<select aria-label="Operation" ' +
    attrs +
    '>' +
    Object.entries(operations)
      .map(
        ([key, [symbol, label]]) =>
          '<option value="' +
          key +
          '" ' +
          (key === n.op ? 'selected' : '') +
          '>' +
          symbol +
          '　' +
          label +
          '</option>',
      )
      .join('') +
    '</select>'
  )
}
const logicKinds = ['operation', 'condition', 'transform', 'boolean', 'wait']
const isDevice = (n) => Object.hasOwn(deviceFields, n.kind)
function outputColor(n, p) {
  const edge = b.edges.find((e) => e[0] === n.id && e[6] === p.id && e[2])
  return edge ? find(edge[1]).pinColors?.[edge[2]] || p.color : p.color
}
function customBody(n, r) {
  const inputs = r.slots.map((s) => slotBar(n, { slots: [s] })).join('')
  const outputs = ports(n, 'outlet')
    .map(
      (p) =>
        '<button class="blockOutput" style="--color:' +
        outputColor(n, p) +
        '" data-output="' +
        p.id +
        '" title="Drag ' +
        esc(p.title) +
        ' to an input"><span>' +
        esc(p.title) +
        '</span><b>' +
        displayValue(n, false, p.id) +
        '</b><i></i></button>',
    )
    .join('')
  return (
    (inputs || outputs
      ? '<div class="blockPorts"><div><small>Inputs</small>' +
        inputs +
        '</div><div><small>Outputs</small>' +
        outputs +
        '</div></div>'
      : '') +
    (r.tones?.length
      ? '<div class="toneControls">' +
        btn('tone-mute', 'VolumeX', n.muted ? 'Unmute' : 'Mute') +
        btn('tone-enable', 'Volume2', 'Enable audio') +
        '</div>'
      : '') +
    (r.error ? '<small>' + esc(r.error) + '</small>' : '')
  )
}
function selectControl(values, field, label, current) {
  return (
    '<select data-logic="' +
    field +
    '" aria-label="' +
    label +
    '">' +
    Object.entries(values)
      .map(
        ([key, name]) =>
          '<option value="' +
          key +
          '" ' +
          (current === key ? 'selected' : '') +
          '>' +
          esc(name) +
          '</option>',
      )
      .join('') +
    '</select>'
  )
}
function operandControl(n, key) {
  const field = deviceFields[n.kind]?.[key]
  const label = field?.[3] || 'Operand ' + key
  const value = n[key] ?? field?.[0]
  const gate = n.kind === 'boolean'
  const conditional = n.kind === 'condition'
  const showNumber = !gate && (!conditional || typeof value !== 'boolean')
  const options = gate
    ? { false: 'False', true: 'True' }
    : { number: 'Number', false: 'False', true: 'True' }
  const chosen =
    gate || typeof value === 'boolean' ? String(Boolean(value)) : 'number'
  const type =
    gate || conditional
      ? '<select class="truthChoice" aria-label="' +
        key +
        ' value type" data-truth="' +
        key +
        '">' +
        Object.entries(options)
          .map(
            ([key, label]) =>
              '<option value="' +
              key +
              '" ' +
              (key === chosen ? 'selected' : '') +
              '>' +
              label +
              '</option>',
          )
          .join('') +
        '</select>'
      : ''
  return (
    type +
    (showNumber
      ? '<input type="number" step="any" aria-label="' +
        label +
        '" title="' +
        label +
        '" data-operand="' +
        key +
        '" value="' +
        esc(value) +
        '">'
      : '')
  )
}
function operandRows(n, r) {
  return r.slots
    .map(
      (slot) =>
        '<div class="operand">' +
        slotBar(n, { slots: [slot] }) +
        (slot.source ? '' : operandControl(n, slot.name)) +
        '</div>',
    )
    .join('')
}
function deviceBody(n, r) {
  const rows = operandRows(n, r)
  if (n.kind === 'led')
    return (
      '<div class="ledPreview"><div class="ledLamp"></div><strong class="deviceStatus">RGB</strong></div>' +
      rows
    )
  return (
    '<div class="toneControls">' +
    btn('tone-mute', 'VolumeX', n.muted ? 'Unmute' : 'Mute') +
    btn('tone-enable', 'Volume2', 'Enable audio') +
    '</div>' +
    rows +
    '<div class="opResult">' +
    selectControl(waveforms, 'waveform', 'Waveform', n.waveform) +
    '<strong class="deviceStatus"></strong></div>'
  )
}
function updateDevice(n, r) {
  const el = card(n)
  const status = el && $('.deviceStatus', el)
  if (!status) return
  if (n.kind === 'led') {
    const values = r.error ? null : r.device
    const channels = values
      ? [values.R, values.G, values.B].map(Math.round)
      : [0, 0, 0]
    $('.ledLamp', el).style.setProperty(
      '--rgb',
      'rgb(' + channels.join(',') + ')',
    )
    status.textContent = r.error
      ? 'Input unavailable'
      : 'RGB ' + channels.join(' / ')
    status.title = r.error || status.textContent
  } else {
    const enable = $('[data-act=tone-enable]', el),
      mute = $('[data-act=tone-mute]', el)
    enable.hidden = tonePlayer.enabled || n.muted
    mute.lastChild.textContent = n.muted ? 'Unmute' : 'Mute'
    mute.setAttribute('aria-pressed', String(!!n.muted))
    status.textContent = r.error
      ? 'Input unavailable'
      : n.muted
        ? 'Muted'
        : !r.device?.play || !r.device.volume
          ? 'Silent'
          : tonePlayer.enabled
            ? 'Playing'
            : 'Audio off'
    status.title = r.error || status.textContent
  }
}
function syncDevices() {
  const tones = []
  const audible = mode !== 'source' && !document.hidden
  for (const n of b.nodes) {
    if (!isDevice(n) && n.kind !== 'custom') continue
    const r = models.get(n.id)
    if (n.kind === 'custom') {
      if (!r.tones?.length) continue
      const el = card(n)
      if (el) {
        const enable = $('[data-act=tone-enable]', el)
        const mute = $('[data-act=tone-mute]', el)
        enable.hidden = tonePlayer.enabled || n.muted
        mute.lastChild.textContent = n.muted ? 'Unmute' : 'Mute'
        mute.setAttribute('aria-pressed', String(!!n.muted))
      }
      if (audible && !r.error && !n.muted) {
        for (const { tone, model, id } of r.tones) {
          if (!model.error) tones.push([tone, model.device, id])
        }
      }
    } else {
      updateDevice(n, r)
      if (audible && n.kind === 'tone' && !r.error) tones.push([n, r.device])
    }
  }
  tonePlayer.sync(tones)
}
document.addEventListener('visibilitychange', () => {
  if (models) syncDevices()
})
function waitLabel(n, r) {
  return (
    r.error ||
    r.inputError ||
    (r.waiting ? 'Waiting · ' : 'Out · ') + displayValue(n)
  )
}
function waitBody(n, r) {
  const delay = r.slots.find((s) => s.name === 'seconds')
  return (
    operandRows(n, { slots: r.slots.filter((s) => s !== delay) }) +
    '<div class="waitDelay">' +
    (delay ? slotBar(n, { slots: [delay] }) : '') +
    (delay?.source
      ? ''
      : '<input data-operand="seconds" type="number" aria-label="Delay in seconds" step="any" min="0" max="' +
        maxWaitSeconds +
        '" value="' +
        esc(n.seconds) +
        '">') +
    '</div><div class="opResult"><strong class="signalValue">' +
    esc(waitLabel(n, r)) +
    '</strong></div>'
  )
}
function arithmeticBody(n, r) {
  const rows = operandRows(n, r)
  return (
    rows +
    '<div class="opResult">' +
    (n.kind === 'operation'
      ? operationSelect(n, 'data-operator')
      : n.kind === 'boolean'
        ? selectControl(
            Object.fromEntries(
              Object.entries(gates).map(([key, [label]]) => [key, label]),
            ),
            'gate',
            'Boolean operator',
            n.gate,
          )
        : (() => {
            const isIf = n.kind === 'condition',
              field = isIf ? 'test' : 'fnName'
            return (
              '<select data-logic="' +
              field +
              '" aria-label="' +
              (isIf ? 'Comparison' : 'Math function') +
              '">' +
              Object.entries(isIf ? comparisons : transforms)
                .map(
                  ([k, [label]]) =>
                    '<option value="' +
                    k +
                    '" ' +
                    (n[field] === k ? 'selected' : '') +
                    '>' +
                    esc(label) +
                    '</option>',
                )
                .join('') +
              '</select>'
            )
          })()) +
    '<strong class="signalValue">' +
    esc(r.error || (r.branch ? r.branch + ' · ' : '= ') + displayValue(n)) +
    '</strong></div>'
  )
}
function oscillatorBody(n, r) {
  const labels = Array.from(
    { length: 5 },
    (_, i) =>
      '<span>' +
      Number((n.min + ((n.max - n.min) * i) / 4).toPrecision(5)) +
      '</span>',
  ).join('')
  const speed = r.slots[0]?.source
  return (
    '<div class="oscRead"><span>' +
    (n.motion === 'pendulum' ? 'Pendulum' : 'Linear') +
    '</span><strong class="signalValue">x = ' +
    displayValue(n) +
    '</strong></div><div class="travel"><i style="left:' +
    100 * r.position +
    '%"></i></div><div class="ruler">' +
    labels +
    '</div><div class="oscSpeed">' +
    slotBar(n, r) +
    (speed
      ? ''
      : '<input type="number" min="0" step="any" aria-label="Speed" data-operand="rate" value="' +
        esc(n.rate) +
        '">') +
    '<span>x / s</span></div>'
  )
}
function updateSignal(n, r, el) {
  const out = $('.signalValue', el)
  if (!out) return
  if (n.kind === 'wait') {
    out.textContent = waitLabel(n, r)
    out.title = out.textContent
  } else if (logicKinds.includes(n.kind)) {
    out.textContent =
      r.error || (r.branch ? r.branch + ' · ' : '= ') + displayValue(n)
    out.title = out.textContent
  } else {
    out.textContent = 'x = ' + displayValue(n)
    $('.travel i', el).style.left = 100 * r.position + '%'
  }
}
function body(n) {
  const r = models.get(n.id)
  return (
    (!r.error &&
    !isPlot(n) &&
    ![
      'variable',
      ...logicKinds,
      'led',
      'tone',
      'custom',
      'outlet',
      'oscillator',
      'drawing',
      'physics',
    ].includes(n.kind)
      ? slotBar(n, r)
      : '') + cardBody({ ...n, text: r.text })
  )
}
function cardBody(n) {
  let r = models.get(n.id),
    lines = n.text.split('\n'),
    k = n.kind
  let inputs = slotBar(n, r)
  if (k === 'custom') return customBody(n, r)
  if (k === 'inlet')
    return (
      '<label class="portValue">Default<input aria-label="Default value" data-operand="value" type="number" step="any" value="' +
      esc(n.value) +
      '"></label><input type="range" aria-label="Test ' +
      esc(n.title) +
      '" min="' +
      n.min +
      '" max="' +
      n.max +
      '" step="' +
      n.step +
      '" value="' +
      n.value +
      '" style="--fill:' +
      (100 * (n.value - n.min)) / (n.max - n.min) +
      '%">'
    )
  if (k === 'outlet')
    return (
      inputs +
      '<div class="readout">' +
      (r.error ? 'Wire a value here' : displayValue(n)) +
      '</div>'
    )
  if (k === 'wait') return waitBody(n, r)
  if (k === 'bool')
    return (
      '<button class="boolToggle" aria-label="Boolean value" aria-pressed="' +
      Boolean(n.value) +
      '" data-act="toggle-bool">' +
      (n.value ? 'True' : 'False') +
      '</button>'
    )
  if (logicKinds.includes(k)) return arithmeticBody(n, r)
  if (isDevice(n)) return deviceBody(n, r)
  if (k === 'oscillator' && !r.error) return oscillatorBody(n, r)
  if (r.error) {
    const missing = r.slots.filter((s) => !s.source && !s.call && !s.optional)
    return (
      (r.tex ? '<div class="formula">' + tex(r.tex) + '</div>' : '') +
      inputs +
      '<div class="missing"><p>' +
      esc(r.error) +
      '</p>' +
      (missing.length
        ? btn(
            'generate',
            'SlidersHorizontal',
            missing.length === 1
              ? 'Create slider'
              : 'Create ' + missing.length + ' sliders',
            '',
            'outline',
          )
        : '') +
      '</div>'
    )
  }
  if (k === 'variable')
    return (
      '<div class="var">' +
      '<i class="symbol">' +
      esc(n.text) +
      '</i>' +
      ' <span>=</span> <b>' +
      esc(+Number(r.val).toFixed(4)) +
      '</b></div>' +
      (n.formula
        ? inputs + esc(n.formula)
        : '<input aria-label="' +
          esc(n.title) +
          '" type="range" min="' +
          n.min +
          '" max="' +
          n.max +
          '" step="' +
          n.step +
          '" value="' +
          n.value +
          '" style="--fill:' +
          (100 * (n.value - n.min)) / (n.max - n.min) +
          '%"><div class="ticks">' +
          n.min +
          '<div class="grow"></div>' +
          n.max +
          '</div>')
    )
  if (['function', 'surface'].includes(k))
    return (
      '<div class="formula">' +
      curves(n, r)
        .map(
          (line) =>
            '<div style="color:' +
            line.color +
            '">' +
            tex(
              line.implicit
                ? line.tex
                : (line.label ||
                    (k === 'function' ? (n.symbol || 'f') + '(x)' : 'z')) +
                    ' = ' +
                    line.tex,
            ) +
            '</div>',
        )
        .join('') +
      '</div>' +
      inputs +
      '<canvas title="Drag to ' +
      (k === 'function'
        ? 'pan · Ctrl + wheel on an axis to zoom it alone'
        : 'rotate') +
      ' · Ctrl + wheel to zoom"></canvas><div class="plotfoot">' +
      icon(k === 'function' ? 'ChartSpline' : 'Box', 15) +
      (k === 'function' ? '2D graph' : '3D graph') +
      '<span class="sampleValue">' +
      esc(sample(n, r)) +
      '</span>' +
      '<div class="grow"></div>' +
      (k === 'surface'
        ? btn('spin', 'Play', '', 'Rotate')
        : btn(
            'equalaxes',
            '',
            '1:1',
            'Equal axis units · keep horizontal scale',
          )) +
      btn('homeplot', 'RotateCcw', '', 'Reset graph view') +
      btn('enlarge', 'Maximize2', '', 'Expand') +
      '</div>'
    )
  if (k === 'equation') return '<div class="formula">' + tex(n.text) + '</div>'
  if (k === 'note' || k === 'block' || k === 'decision') return md(n.text)
  if (k === 'drawing' || k === 'physics')
    return (
      inputs +
      '<canvas></canvas>' +
      (k === 'physics'
        ? '<span class="sampleValue">' + esc(sample(n, r)) + '</span>'
        : '')
    )
  if (k === 'code')
    return (
      '<pre>' +
      esc(n.text) +
      '</pre>' +
      btn('run', 'Play', 'Run') +
      '<output>' +
      esc(n.output) +
      '</output>'
    )
  if (k === 'table')
    return (
      '<table>' +
      sheet(n.text)
        .map(
          (l, i) =>
            '<tr>' +
            l
              .map(
                (v, j) =>
                  '<td contenteditable="plaintext-only" data-cell="' +
                  i +
                  ',' +
                  j +
                  '">' +
                  esc(v) +
                  '</td>',
              )
              .join('') +
            '</tr>',
        )
        .join('') +
      '</table>'
    )
  if (k === 'kanban')
    return (
      '<div class="kan">' +
      ['To do', 'Doing', 'Done']
        .map(
          (t) =>
            '<div>' +
            t +
            lines
              .map((l, i) =>
                l.startsWith(t + '|')
                  ? btn('task:' + i, '', l.slice(t.length + 1), 'Advance task')
                  : '',
              )
              .join('') +
            '</div>',
        )
        .join('') +
      '</div>'
    )
  if (k === 'circuit')
    return (
      '<svg viewBox="0 0 260 90" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 45V16H250V74H10V45"/>' +
      n.text
        .split(',')
        .map(
          (part, i, arr) =>
            '<g transform="translate(' +
            (10 + (240 * (i + 0.5)) / arr.length) +
            ' 16)"><rect fill="var(--card)" stroke="none" x="-18" y="-13" width="36" height="26"/>' +
            (part === 'R'
              ? '<path d="M-18 0l5 -7 6 14 7 -14 7 14 6 -14 5 7"/>'
              : part === 'C'
                ? '<path d="M-18 0H-4M4 0H18M-4 -12V12M4 -12V12"/>'
                : '<circle r="12"/><path d="M-18 0H-12M12 0H18"/>') +
            '<text y="36" stroke="none" fill="currentColor" text-anchor="middle">' +
            esc(part) +
            '</text></g>',
        )
        .join('') +
      '</svg>'
    )
  let rows = sheet(n.text).filter((l) => isFinite(+l[1])),
    max = Math.max(1, ...rows.map((l) => +l[1] + (+l[2] || 0)))
  if (n.chart === 'Line') {
    let pts = rows.map(([, v], i) => [
      12 + (250 * i) / Math.max(1, rows.length - 1),
      124 - (110 * v) / max,
    ])
    return (
      '<svg viewBox="0 0 275 155"><path d="M10 4V124H268" stroke="var(--muted)" fill="none"/><polyline points="' +
      pts.join(' ') +
      '" stroke="var(--color)" stroke-width="2" fill="none"/>' +
      pts
        .map(
          ([x, y], i) =>
            '<circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="4" fill="var(--color)"><title>' +
            esc(rows[i][1]) +
            '</title></circle><text x="' +
            x +
            '" y="144" text-anchor="middle" font-size="10" fill="var(--sub)">' +
            esc(rows[i][0]) +
            '</text>',
        )
        .join('') +
      '</svg>'
    )
  }
  if (n.chart === 'Pie') {
    let total = rows.reduce((s, l) => s + Math.max(0, +l[1]), 0),
      angle = 0
    if (!total) return 'Enter positive values'
    return (
      '<svg viewBox="0 0 275 155">' +
      rows
        .map(([label, v], i) => {
          let start = angle,
            col = 'hsl(' + (160 + 65 * i) + ' 65% 68%)',
            part = (100 * Math.max(0, +v)) / total
          angle += part
          return (
            '<circle cx="78" cy="77" r="48" fill="none" stroke="' +
            col +
            '" stroke-width="37" pathLength="100" stroke-dasharray="' +
            part +
            ' ' +
            (100 - part) +
            '" stroke-dashoffset="' +
            -start +
            '" transform="rotate(-90 78 77)"/><text x="162" y="' +
            (22 + 18 * i) +
            '" font-size="12" fill="' +
            col +
            '">' +
            esc(label) +
            ' ' +
            Math.round(part) +
            '%</text>'
          )
        })
        .join('') +
      '</svg>'
    )
  }
  return rows
    .map(
      ([name, a, d]) =>
        '<div class="bar">' +
        esc(name) +
        '<div><b style="margin-left:' +
        (d ? (100 * a) / max : 0) +
        '%;width:' +
        (100 * (d || a)) / max +
        '%"></b></div>' +
        esc(d || a) +
        '</div>',
    )
    .join('')
}
function paint(n) {
  let c = $('canvas', card(n)),
    r = models.get(n.id)
  if (!c || r.error) return
  if (n.kind === 'function') {
    const { sx, sy, range, vertical } = plotView(n, c)
    const equal = $('[data-act=equalaxes]', card(n))
    equal?.classList.toggle('equal', Math.abs(1 - sx / sy) < 1e-6)
    wave(
      c,
      r.fn,
      n.color,
      range,
      n.offset,
      vertical,
      n.center,
      r.implicit,
      curves(n, r),
      {
        ...pref,
        point: n.sampleX == null ? null : [n.sampleX, r.val, r.selected],
      },
    )
  }
  if (n.kind === 'surface') surface(c, r.fn, n, undefined, curves(n, r), pref)
  if (n.kind === 'drawing') {
    c.width = c.clientWidth * 2
    c.height = c.clientHeight * 2
    let g = c.getContext('2d')
    const scale = 2 * (r.scope.scale ?? 1)
    g.scale(scale, scale)
    g.strokeStyle = hue(n)
    g.lineWidth = 2
    g.lineCap = 'round'
    for (let path of n.paths || []) {
      g.beginPath()
      for (let p of path) g.lineTo(...p)
      g.stroke()
    }
  }
}
function content(n) {
  return (
    '<article id="n' +
    n.id +
    '" data-id="' +
    n.id +
    '" class="' +
    n.kind +
    (selection.has(n.id) ? ' selected' : '') +
    '" style="--color:' +
    hue(n) +
    ';left:' +
    n.x +
    'px;top:' +
    n.y +
    'px;width:' +
    n.w +
    'px;height:' +
    n.h +
    'px;--scale:' +
    (n.w - 2) / 216 +
    '">' +
    (n.kind === 'variable' ? '<div class="sliderFace">' : '') +
    '<div class="head">' +
    icon(types[n.kind][0], 19) +
    '<strong>' +
    esc(n.title) +
    '</strong>' +
    btn('options', 'Ellipsis', '', 'Node options') +
    '</div><div class="body">' +
    body(n) +
    '</div>' +
    (n.kind === 'variable' ? '</div>' : '') +
    (['custom', 'outlet', 'led', 'tone'].includes(n.kind)
      ? ''
      : '<div class="port" title="Drag to connect"></div>') +
    '<div class="resize"></div></article>'
  )
}
function refresh() {
  pinBindings(b)
  models = compile(b, simulationTime, oscillatorClock)
  for (let n of b.nodes) {
    let el = card(n)
    if (!el) continue
    if (isDevice(n) && el.contains(document.activeElement)) continue
    if (
      [...logicKinds, 'oscillator'].includes(n.kind) &&
      el.contains(document.activeElement) &&
      $('.signalValue', el)
    ) {
      updateSignal(n, models.get(n.id), el)
      continue
    }
    if (n.kind === 'inlet') {
      const slider = $('input[type=range]', el),
        field = $('[data-operand=value]', el)
      Object.assign(slider, {
        min: n.min,
        max: n.max,
        step: n.step,
        value: n.value,
      })
      slider.style.setProperty(
        '--fill',
        (100 * (n.value - n.min)) / (n.max - n.min) + '%',
      )
      if (field !== document.activeElement) field.value = n.value
      continue
    }
    if (n.kind === 'variable' && !n.formula) {
      let input = $('input', el)
      if (input) {
        input.value = n.value
        input.style.setProperty(
          '--fill',
          (100 * (n.value - n.min)) / (n.max - n.min) + '%',
        )
        $('.var b', el).textContent = n.value
        continue
      }
    }
    if (
      (models.get(n.id).slots.length &&
        !(n.kind === 'table' && el.contains(document.activeElement))) ||
      [
        'function',
        'surface',
        'chart',
        'variable',
        'timeline',
        'physics',
      ].includes(n.kind)
    ) {
      $('.body', el).innerHTML = body(n)
      paint(n)
    }
  }
  syncDevices()
}
function toolbar() {
  $('#tools').innerHTML = [
    ['select', 'MousePointer2', 'Select (V)'],
    ['pan', 'Hand', 'Pan (H)'],
    ['link', 'Cable', 'Connect (C)'],
    [],
    ...(builder
      ? [
          ['insert:inlet', 'LogIn', 'Input'],
          ['insert:outlet', 'LogOut', 'Output'],
          ['insert:condition', 'Split', 'If / Else'],
          ['insert:operation', 'Calculator', 'Arithmetic'],
        ]
      : [
          ['insert:note', 'StickyNote', 'Note (N)'],
          ['insert:function', 'ChartSpline', 'Function (F)'],
          ['insert:surface', 'Box', '3D surface'],
          ['insert:equation', 'Sigma', 'Equation'],
          ['insert:drawing', 'Pencil', 'Draw'],
        ]),
    [],
    ['add', 'Plus', 'All nodes'],
  ]
    .map(([a, i, t]) =>
      a ? btn(a, i, '', t, a === tool ? 'chosen' : '') : '<em></em>',
    )
    .join('')
  stage.dataset.tool = tool
}
function render(reset = false) {
  if (drag?.type === 'marquee') {
    drag.box.remove()
    drag = null
  }
  const valid = new Set(b.nodes.map((n) => n.id))
  selection = new Set([...selection].filter((id) => valid.has(id)))
  if (!selection.has(sel)) sel = [...selection].at(-1)
  hideMenu()
  cancelWire()
  nav()
  pinBindings(b)
  models = compile(b, simulationTime, oscillatorClock)
  anim.clear()
  stage.className = mode
  if (mode === 'canvas') {
    stage.innerHTML =
      '<div id="world"><svg id="wires" width="1" height="1" fill="none"></svg>' +
      b.nodes.map(content).join('') +
      '<svg id="rubber" width="1" height="1" fill="none"><path id="wire" stroke-width="2.5"/></svg></div><div id="tools"></div><div id="zoom">' +
      btn('minus', 'Minus') +
      '<button id="percent" data-act="reset"></button>' +
      btn('plus', 'Plus') +
      '<em></em>' +
      btn('fit', 'Scan', '', 'Fit all (0)') +
      '</div>' +
      (pref.map ? '<div id="map" data-act="fit"></div>' : '')
    toolbar()
    wires()
    if (reset) fit()
    else transform()
  } else if (mode === 'page') {
    stage.innerHTML =
      '<div class="paper"><h1>' +
      esc(b.title) +
      '</h1>' +
      b.nodes.map(content).join('') +
      backlinks() +
      '</div>'
  } else {
    stage.innerHTML =
      '<div class="paper"><h1>' +
      esc(b.title) +
      '</h1>' +
      b.nodes
        .map(
          (n) =>
            '<label data-id="' +
            n.id +
            '">' +
            esc(n.title) +
            '<textarea rows="' +
            Math.max(2, n.text.split('\n').length + 1) +
            '">' +
            esc(n.text) +
            '</textarea></label>',
        )
        .join('') +
      backlinks() +
      '</div>'
    return
  }
  b.nodes.forEach(paint)
  syncDevices()
}
function backlinks() {
  return (
    '<h3>Backlinks</h3>' +
    (db.boards
      .filter((x) =>
        x.nodes.some((n) => n.text.includes('[[' + b.title + ']]')),
      )
      .map((x) => btn('open:' + x.id, 'Link', x.title))
      .join('') || 'No linked pages')
  )
}
let activePlot = null,
  anchorPoint = { x: innerWidth / 2, y: innerHeight / 2 },
  movingEditor
function closePanel() {
  activePlot = null
  movingEditor = null
  dlg.close()
}
function placeEditor(x, y) {
  dlg.style.left =
    Math.max(8, Math.min(x, innerWidth - dlg.offsetWidth - 8)) + 'px'
  dlg.style.top =
    Math.max(8, Math.min(y, innerHeight - dlg.offsetHeight - 8)) + 'px'
}
function positionEditor() {
  const { x, y } = anchorPoint
  const left =
    x + dlg.offsetWidth + 18 <= innerWidth || x < dlg.offsetWidth + 16
      ? x + 9
      : x - dlg.offsetWidth - 9
  placeEditor(left, y - 18)
}
function keepEditorVisible() {
  if (dlg.open && !dlg.matches(':modal'))
    placeEditor(dlg.offsetLeft, dlg.offsetTop)
}
new ResizeObserver(keepEditorVisible).observe(dlg)
dlg.onpointerdown = (e) => {
  if (
    e.button ||
    dlg.matches(':modal') ||
    !e.target.closest('form > h2') ||
    e.target.closest('button,input')
  )
    return
  movingEditor = {
    id: e.pointerId,
    x: e.clientX - dlg.offsetLeft,
    y: e.clientY - dlg.offsetTop,
  }
  dlg.setPointerCapture(e.pointerId)
  e.preventDefault()
}
dlg.onpointermove = (e) => {
  if (movingEditor?.id === e.pointerId)
    placeEditor(e.clientX - movingEditor.x, e.clientY - movingEditor.y)
}
dlg.onlostpointercapture = () => (movingEditor = null)
function popup(title, html, submit) {
  activePlot = null
  delete dlg.dataset.editing
  delete dlg.dataset.kind
  delete dlg.dataset.modified
  dlg.oninput = null
  dlg.innerHTML =
    '<form><h2>' +
    esc(title) +
    '<div class="grow"></div>' +
    btn('close', 'X') +
    '</h2>' +
    html +
    (submit
      ? '<div class="actions">' +
        btn('close', '', 'Cancel') +
        '<button class="primary" type="submit">Save</button></div>'
      : '') +
    '</form>'
  $$('button[data-act]', dlg).forEach((el) => (el.type = 'button'))
  $('form', dlg).onsubmit = (e) => {
    e.preventDefault()
    if (submit && submit(Object.fromEntries(new FormData(e.target))) !== false)
      closePanel()
  }
  const modal = title === 'Shortcuts'
  if (dlg.open && modal !== dlg.matches(':modal')) closePanel()
  dlg.className = modal ? '' : 'floating'
  dlg.style.removeProperty('left')
  dlg.style.removeProperty('top')
  dlg.setAttribute('aria-label', title)
  if (!dlg.open) {
    if (modal) dlg.showModal()
    else dlg.show()
  }
  if (!modal) positionEditor()
  dlg.scrollTop = 0
  $('input:not([type=color]),textarea', dlg)?.focus()
}
const input = (name, title, value, type = 'text', attr = '') =>
  '<label>' +
  title +
  '<input name="' +
  name +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '" ' +
  attr +
  '></label>'
const area = (name, title, value) =>
  '<label>' +
  title +
  '<textarea name="' +
  name +
  '" rows="5">' +
  esc(value) +
  '</textarea></label>'
async function update(action) {
  const result = await request('/updates', { action })
  if (result.ready && action === 'download')
    toast(
      'Axiom ' +
        result.ready.version +
        ' ready · Restart to install · Settings → Updates',
    )
  return result
}
function settings() {
  showSettings({
    update,
    pref,
    agent,
    offline,
    vault,
    icon,
    esc,
    onSave: (settings, control) => {
      Object.assign(pref, settings)
      agent?.close()
      agent = null
      $('#agent').style.display = 'none'
      if (control && !offline) {
        agent = new EventSource('/events/' + uid())
        agent.onmessage = agentAction
      }
      apply()
      render()
    },
  })
}
const mathTools = [
  ['Fraction', '\\frac{#0}{#?}'],
  ['Root', '\\sqrt{#0}'],
  ['Power', '^{#?}'],
  ['Integral', '\\int_{#?}^{#?}'],
  ['Sum', '\\sum_{#?}^{#?}'],
  ['Sine', '\\sin(#0)'],
  ['π', '\\pi'],
]
function edit(n) {
  if (n.kind === 'custom') return beginBlock(n)
  if (
    [
      'inlet',
      'outlet',
      'condition',
      'transform',
      'boolean',
      'bool',
      'wait',
      'led',
      'tone',
    ].includes(n.kind)
  ) {
    popup(
      'Edit ' + types[n.kind][1],
      input('title', 'Name', n.title, 'text', 'required maxlength="64"') +
        (n.kind === 'inlet'
          ? input(
              'value',
              'Default value',
              n.value,
              'number',
              'step=any required',
            )
          : n.kind === 'outlet'
            ? '<p>Wire a value here to expose it on the block.</p>'
            : '<p>Use the controls on the card to change its calculation.</p>'),
      (p) => {
        if (!p.title.trim()) {
          toast('Choose a name')
          return false
        }
        checkpoint()
        n.title = p.title.trim()
        if (n.kind === 'inlet') sliderValue(n, Number(p.value))
        changed()
        render()
      },
    )
    dlg.dataset.editing = n.id
    $('[name=title]', dlg).select()
    return
  }
  let k = n.kind,
    plot = ['function', 'surface'].includes(k),
    eq = k === 'equation',
    v = k === 'variable'
  let hints = {
    variable: 'Default symbol • each wire can use a different input name',
    function: 'Expression or equation • y = 2, f(x) = sin(x)',
    surface: 'Expression in x and y • z = x² + y²',
    note: 'Markdown • $math$ and [[page]]',
    table: 'Rows • formulas like =B2*2 and =SUM(B2:B4)',
    chart: 'Label, value • or connect a table',
    timeline: 'Task, start, duration',
    physics: 'Length in meters • expression',
    code: 'JavaScript • inputs is an array of linked values',
    kanban: 'Column|Task • To do, Doing, Done',
    circuit: 'Series components • V, R, C',
  }
  popup(
    'Edit ' + types[k][1].toLowerCase(),
    '<div class="fields">' +
      input('title', v ? 'Slider name' : 'Title', n.title, 'text', 'required') +
      input('color', 'Color', n.color, 'color') +
      '</div>' +
      (eq || k === 'note'
        ? '<div id="mathbar">' +
          mathTools.map(([label], i) => btn('math:' + i, '', label)).join('') +
          '</div><div id="visual"></div>'
        : '') +
      (k === 'chart'
        ? '<label>Chart type<select name="chart">' +
          ['Bar', 'Line', 'Pie']
            .map(
              (t) =>
                '<option ' +
                (n.chart === t ? 'selected' : '') +
                '>' +
                t +
                '</option>',
            )
            .join('') +
          '</select></label>'
        : '') +
      (k === 'oscillator'
        ? '<label>Movement<select name="motion"><option value="linear">Linear</option><option value="pendulum" ' +
          (n.motion === 'pendulum' ? 'selected' : '') +
          '>Pendulum</option></select></label><div class="fields">' +
          input('min', 'Left endpoint', n.min, 'number', 'step=any required') +
          input('max', 'Right endpoint', n.max, 'number', 'step=any required') +
          '</div>' +
          input(
            'rate',
            'Average speed (x units / second)',
            n.rate,
            'number',
            'min=0 step=any required',
          ) +
          '<p class="cycleTime"></p><small>A connected speed overrides the local value. Pendulum motion eases at each end.</small>'
        : k === 'operation'
          ? '<label>Operation' +
            operationSelect(n, 'name="op"') +
            '</label><div class="fields">' +
            ['A', 'B']
              .map((key) =>
                input(
                  key,
                  key + ' constant',
                  n[key],
                  'number',
                  'step=any required',
                ),
              )
              .join('') +
            '</div><small>Wire either input to override its constant. The order is A then B.</small>'
          : plot
            ? plotFields(n)
            : k === 'drawing'
              ? ''
              : area('text', eq ? 'LaTeX' : hints[k] || 'Content', n.text)) +
      (metrics[k]
        ? '<label>Numeric output<select name="metric">' +
          Object.entries(metrics[k])
            .map(
              ([key, title]) =>
                '<option value="' +
                key +
                '" ' +
                (key === n.metric ? 'selected' : '') +
                '>' +
                title +
                '</option>',
            )
            .join('') +
          '</select></label>'
        : '') +
      (k === 'table'
        ? input(
            'cell',
            'Output cell',
            n.cell || 'B2',
            'text',
            'pattern="[A-Za-z][1-9][0-9]*"',
          )
        : '') +
      (k === 'physics'
        ? '<div class="fields">' +
          input(
            'amplitude',
            'Amplitude (°)',
            n.amplitude ?? 18,
            'number',
            'step=any min=0 max=180 required',
          ) +
          input(
            'gravity',
            'Gravity (m/s²)',
            n.gravity ?? 9.81,
            'number',
            'step=any min=.01 required',
          ) +
          '</div>'
        : !plot && !v && !['drawing', 'oscillator', 'operation'].includes(k)
          ? '<small>Use {{name}} to create a numeric input.</small>'
          : '') +
      (v
        ? '<div class="fields">' +
          ['min', 'value', 'max', 'step']
            .map((k) => input(k, k, n[k], 'number', 'step=any required'))
            .join('') +
          '</div>' +
          input(
            'formula',
            'Optional expression from linked variables',
            n.formula,
          )
        : ''),
    (p) => {
      if (
        v &&
        (+p.max <= +p.min ||
          +p.step <= 0 ||
          +p.value < +p.min ||
          +p.value > +p.max)
      ) {
        let field = $('[name=value]')
        field.setCustomValidity('Check bounds and step')
        field.reportValidity()
        dlg.oninput = () => field.setCustomValidity('')
        return false
      }
      const transaction = plot ? activePlot.commit(p) : null
      if (transaction === false) return false
      checkpoint()
      for (let [k, v] of Object.entries(p))
        n[k] = [
          'min',
          'max',
          'value',
          'step',
          'range',
          'vertical',
          'gravity',
          'amplitude',
          'rate',
          'A',
          'B',
        ].includes(k)
          ? +v
          : v
      prune(b, n)
      transaction?.apply()
      if (transaction?.create.length) {
        makeSliders(n, transaction.create, transaction)
        closePanel()
      }
      changed()
      render(!!transaction?.create.length)
    },
  )
  dlg.dataset.editing = n.id
  const title = $('h2', dlg)
  const fields = $('.fields', dlg)
  title.firstChild.remove()
  title.prepend(fields)
  title.insertAdjacentHTML(
    'afterbegin',
    '<span title="Drag editor">' + icon('GripVertical') + '</span>',
  )
  for (const label of $$('label', fields)) {
    const input = $('input', label)
    input.setAttribute('aria-label', label.firstChild.textContent)
    input.title = input.getAttribute('aria-label')
    label.replaceWith(input)
  }
  dlg.dataset.kind = k
  positionEditor()

  let text = $('textarea', dlg)
  if (text) text.focus()
  if (k === 'oscillator') {
    const form = $('form', dlg)
    const update = () => {
      const lo = form.elements.min.valueAsNumber,
        hi = form.elements.max.valueAsNumber,
        rate = form.elements.rate.valueAsNumber
      form.elements.max.setCustomValidity(
        hi <= lo ? 'Right endpoint must exceed left endpoint' : '',
      )
      $('.cycleTime', form).textContent =
        hi > lo && rate > 0
          ? Number(((hi - lo) / rate).toPrecision(5)) +
            ' s per crossing · ' +
            Number(((2 * (hi - lo)) / rate).toPrecision(5)) +
            ' s per cycle'
          : rate === 0
            ? 'Stationary'
            : ''
    }
    form.addEventListener('input', update)
    update()
  }
  if (plot) {
    activePlot = plotEditor({
      dlg,
      n,
      b,
      colors,
      offline,
      pref,
      time: () => simulationTime,
      oscillatorClock,
      tex,
    })
    return
  }
  if (eq || k === 'note') {
    text.addEventListener('keydown', (e) => {
      if (e.altKey && /^[1-7]$/.test(e.key)) {
        e.preventDefault()
        action('math:' + (+e.key - 1))
      }
    })
  }
  if (k === 'note') {
    const bar = $('#mathbar'),
      preview = document.createElement('div')
    preview.className = 'notePreview'
    preview.hidden = true
    text.closest('label').after(preview)
    const tools = document.createElement('div')
    tools.className = 'writingTools'
    bar.before(tools)
    function format(before, after) {
      let i = text.selectionStart,
        j = text.selectionEnd
      text.setRangeText(before + text.value.slice(i, j) + after, i, j, 'end')
      text.setSelectionRange(i + before.length, j + before.length)
      text.focus()
      text.dispatchEvent(new Event('input', { bubbles: true }))
    }
    for (const [label, ic, before, after] of [
      ['Heading', 'Heading2', '## ', ''],
      ['Bold', 'Bold', '**', '**'],
      ['Italic', 'Italic', '*', '*'],
      ['Code', 'Code', '`', '`'],
      ['Page link', 'Link', '[[', ']]'],
    ]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.title = label
      button.innerHTML = icon(ic)
      button.onclick = () => format(before, after)
      tools.append(button)
    }
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.textContent = 'Preview'
    toggle.onclick = () => {
      preview.hidden = !preview.hidden
      if (!preview.hidden) preview.innerHTML = md(text.value)
      text.closest('label').hidden = bar.hidden = !preview.hidden
      for (const button of tools.children)
        if (button !== toggle) button.hidden = !preview.hidden
      toggle.textContent = preview.hidden ? 'Preview' : 'Write'
      if (preview.hidden) text.focus()
    }
    tools.append(toggle)
    text.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && ['b', 'i'].includes(e.key)) {
        e.preventDefault()
        let mark = e.key === 'b' ? '**' : '*'
        format(mark, mark)
      }
    })
  }
  if (eq && !offline) {
    const load = () => {
      if (!text.isConnected || !dlg.open) return
      MathfieldElement.fontsDirectory = '/fonts'
      MathfieldElement.soundsDirectory = null
      let mf = document.createElement('math-field')
      mf.value = n.text
      $('#visual').append(mf)
      const source = text.closest('label')
      source.hidden = true
      let toggle = document.createElement('button')
      toggle.type = 'button'
      toggle.textContent = 'LaTeX'
      $('#mathbar').append(toggle)
      toggle.onclick = () => {
        source.hidden = !source.hidden
        mf.hidden = !source.hidden
        toggle.textContent = source.hidden ? 'LaTeX' : 'Visual math'
        ;(source.hidden ? mf : text).focus()
      }
      mf.onkeydown = (e) => {
        if (e.altKey && /^[1-7]$/.test(e.key)) {
          e.preventDefault()
          action('math:' + (+e.key - 1))
        }
      }
      mf.oninput = () => (text.value = mf.value)
      text.oninput = () => (mf.value = text.value)
      mf.focus()
    }
    if (window.MathfieldElement) load()
    else {
      let s = document.createElement('script')
      s.src = '/mathlive.min.js'
      s.onload = load
      document.head.append(s)
    }
  }
  if (eq || k === 'note') {
    const suggest = document.createElement('div')
    text.after(suggest)
    text.addEventListener('input', () => {
      let token = text.value
        .slice(0, text.selectionStart)
        .match(/\\([a-z]+)$/i)?.[1]
      suggest.innerHTML = token
        ? [
            'frac',
            'sqrt',
            'sin',
            'cos',
            'tan',
            'int',
            'sum',
            'pi',
            'alpha',
            'beta',
            'gamma',
            'theta',
            'lambda',
            'infty',
            'lim',
            'log',
            'vec',
            'partial',
            'prod',
          ]
            .filter((t) => t.startsWith(token))
            .map((t) => btn('latex:' + t, '', t))
            .join('')
        : ''
    })
    suggest.className = 'latexlist'
    text.oncontextmenu = (e) => {
      e.preventDefault()
      $('#mathbar').classList.toggle('highlight')
      $('#mathbar').scrollIntoView({ block: 'nearest' })
    }
  }
}
function add(k, x, y, opts = {}, onCreate) {
  let [, label, , def, w, h] = types[k],
    p = coords(stage.clientWidth / 2, stage.clientHeight / 2)
  if (['inlet', 'outlet'].includes(k) && !opts.title) {
    let i = 1
    while (b.nodes.some((m) => m.kind === k && m.title === label + ' ' + i)) i++
    opts.title = label + ' ' + i
  }
  if (k === 'variable' && !opts.text)
    opts.text = 'abcdefghijklm'
      .split('')
      .find((l) => !b.nodes.some((n) => n.kind === k && n.text === l))
  let n = node(k, x ?? p.x - w / 2, y ?? p.y - h / 2, opts.title, opts.text)
  if (k === 'function') {
    n.range = pref.xRange
    n.vertical = pref.yRange
  }
  if (k === 'physics') {
    n.amplitude = pref.amplitude
    n.gravity = pref.gravity
  }
  if (k === 'variable') {
    n.color = nextColor()
    n.min = -5
    if (!opts.title) n.title = 'Variable ' + n.text
  }
  outputOptions(n, opts)
  checkpoint()
  b.nodes.push(n)
  onCreate?.(n)
  select(n.id)
  mode = 'canvas'
  tool = 'select'
  changed()
  render()
  return n
}
function open(x) {
  b = x
  pinBindings(b)
  select(null)
  link = null
  mode = 'canvas'
  tool = 'select'
  render(true)
}
function setSelection(ids, primary = [...ids].at(-1)) {
  selection = ids
  sel = primary
  $$('article', stage).forEach((el) =>
    el.classList.toggle('selected', ids.has(el.dataset.id)),
  )
}
function select(id) {
  setSelection(new Set(id ? [id] : []), id)
}
function remove(n) {
  if (!n) return
  const ids = selection.has(n.id) ? selection : new Set([n.id])
  checkpoint()
  b.nodes = b.nodes.filter((m) => !ids.has(m.id))
  b.edges = b.edges.filter((e) => !ids.has(e[0]) && !ids.has(e[1]))
  select(null)
  changed()
  render()
}
function captureSelection(ids) {
  const nodes = b.nodes.filter((n) => ids.has(n.id))
  const edges = b.edges.filter((e) => ids.has(e[0]) && ids.has(e[1]))
  return structuredClone({ nodes, edges, board: b.id, offset: 0 })
}
function pasteSelection(clip, point) {
  if (!clip?.nodes.length) return
  if (
    !builder &&
    clip.nodes.some((n) => ['inlet', 'outlet'].includes(n.kind))
  ) {
    toast('Input and Output placeholders belong in the block editor')
    return
  }
  if (builder && clip.nodes.some((n) => !builderKinds.includes(n.kind))) {
    toast('This selection includes nodes unavailable in the block editor')
    return
  }
  const box = bounds(clip.nodes)
  const target =
    point ||
    (clip.board !== b.id
      ? coords(stage.clientWidth / 2, stage.clientHeight / 2)
      : { x: box.x + box.w / 2, y: box.y + box.h / 2 })
  const offset = point ? 0 : (clip.offset += 36)
  const dx = target.x - box.x - box.w / 2 + offset
  const dy = target.y - box.y - box.h / 2 + offset
  const { nodes, edges } = structuredClone(clip)
  const ids = new Map()
  for (const n of nodes) {
    const id = uid()
    ids.set(n.id, id)
    n.id = id
    n.x += dx
    n.y += dy
    delete n.file
    if (n.graph) n.graph.id = uid()
  }
  for (const edge of edges) {
    edge[0] = ids.get(edge[0])
    edge[1] = ids.get(edge[1])
    if (edge[5]) edge[5] = edge[5].map(([x, y]) => [x + dx, y + dy])
  }
  checkpoint()
  b.nodes.push(...nodes)
  b.edges.push(...edges)
  setSelection(new Set(ids.values()))
  changed()
  render()
}
function zoom(f, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
  let z = Math.min(pref.zoomLimit, Math.max(0.07, view.z * f))
  view.x = x - ((x - view.x) * z) / view.z
  view.y = y - ((y - view.y) * z) / view.z
  view.z = z
  transform()
}
function coords(x, y) {
  return { x: (x - view.x) / view.z, y: (y - view.y) / view.z }
}
function search() {
  popup(
    'Search vault',
    input('query', 'Find pages and nodes', '') + '<div id="results"></div>',
  )
  const run = () => {
    let q = $('[name=query]').value.toLowerCase()
    $('#results').innerHTML =
      db.boards
        .map(
          (x) =>
            (x.title.toLowerCase().includes(q)
              ? btn('open:' + x.id, 'LayoutDashboard', x.title)
              : '') +
            x.nodes
              .filter(
                (n) => q && (n.title + ' ' + n.text).toLowerCase().includes(q),
              )
              .map((n) =>
                btn(
                  'go:' + x.id + ':' + n.id,
                  types[n.kind][0],
                  x.title + ' / ' + n.title,
                ),
              )
              .join(''),
        )
        .join('') || 'No matches'
  }
  $('[name=query]').oninput = run
  run()
}
function network() {
  let list = db.boards,
    p = list.map((_, i) => [
      230 + 154 * Math.cos((2 * Math.PI * i) / list.length),
      174 + 129 * Math.sin((2 * Math.PI * i) / list.length),
    ])
  popup(
    'Vault graph',
    '<svg viewBox="0 0 460 348">' +
      list
        .map((x, i) =>
          list
            .map((y, j) =>
              x.nodes.some((n) => n.text.includes('[[' + y.title + ']]'))
                ? '<path stroke="var(--accent)" d="M' +
                  p[i] +
                  'L' +
                  p[j] +
                  '"/>'
                : '',
            )
            .join(''),
        )
        .join('') +
      list
        .map(
          (x, i) =>
            '<g data-act="open:' +
            x.id +
            '" transform="translate(' +
            p[i] +
            ')"><circle r="' +
            (7 + x.nodes.length) +
            '" fill="var(--accent)"/><text y="29" text-anchor="middle" font-size="12" fill="var(--text)">' +
            esc(x.title) +
            '</text></g>',
        )
        .join('') +
      '</svg><p>Link pages with [[page name]] in a note.</p>',
  )
}
function run(n) {
  let inputs = models.get(n.id).deps?.map((x) => models.get(x.id).val)
  let frame = document.createElement('iframe')
  frame.sandbox = 'allow-scripts'
  frame.hidden = true
  frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:"><script>onmessage=e=>{let w=new Worker(URL.createObjectURL(new Blob(["onmessage=e=>{try{postMessage(Function('inputs',e.data.code)(e.data.inputs))}catch(err){postMessage(err.message)}}"],{type:'text/javascript'})));w.onmessage=r=>parent.postMessage(r.data,'*');w.postMessage(e.data)}<\/script>`
  function finish(out) {
    removeEventListener('message', receive)
    frame.remove()
    clearTimeout(timer)
    checkpoint()
    n.output =
      typeof out === 'object' ? JSON.stringify(out) : String(out).slice(0, 1500)
    n.value = Number(out) || 0
    changed()
    render()
  }
  function receive(e) {
    if (e.source === frame.contentWindow) finish(e.data)
  }
  let timer = setTimeout(() => finish('Execution timed out'), 2400)
  addEventListener('message', receive)
  frame.onload = () =>
    frame.contentWindow.postMessage(
      { inputs, code: models.get(n.id).text },
      '*',
    )
  document.body.append(frame)
}
function action(act, n = selected(), event) {
  let [a, ...rest] = act.split(':'),
    v = rest.join(':')
  if (
    builder &&
    ([
      'new',
      'import',
      'search',
      'open',
      'go',
      'mode',
      'folder',
      'settings',
      'export',
      'graph',
      'wiki',
      'enlarge',
    ].includes(a) ||
      (a === 'insert' && !builderKinds.includes(v)))
  )
    return
  if (
    [
      'open',
      'go',
      'insert',
      'close',
      'edit',
      'delete',
      'copy',
      'keep',
      'file',
      'unlink',
      'wiki',
      'download',
    ].includes(a)
  )
    closePanel()
  switch (a) {
    case 'save-block':
      if (builder) return finishBlock(true)
      break
    case 'exit-block':
      if (builder) return finishBlock(false)
      break
    case 'reuse': {
      if (builder) return
      const graph = structuredClone(db.blocks.find((x) => x.id === v))
      closePanel()
      graph.id = uid()
      const entry =
        origin || coords(stage.clientWidth / 2, stage.clientHeight / 2)
      const copy = node('custom', 0, 0)
      checkpoint()
      replaceGraph(b, copy, graph)
      Object.assign(copy, dropPosition(entry, copy.w, copy.h))
      b.nodes.push(copy)
      select(copy.id)
      changed()
      render()
      origin = null
      break
    }
    case 'sidebar':
      document.documentElement.classList.toggle('collapsed')
      fit()
      break
    case 'mode':
      mode = v
      render()
      break
    case 'open':
    case 'go':
      open(db.boards.find((x) => x.id === rest[0]))
      if (rest[1]) {
        select(rest[1])
        fit([selected()])
      }
      break
    case 'wiki': {
      let x = db.boards.find((x) => x.title === v)
      if (x) open(x)
      else toast('Page not found')
      break
    }
    case 'new':
    case 'rename':
    case 'folder':
      popup(
        a === 'new'
          ? 'New canvas'
          : a === 'folder'
            ? 'New folder'
            : 'Page details',
        (a === 'folder'
          ? ''
          : input(
              'title',
              'Title',
              a === 'new' ? '' : b.title,
              'text',
              'required',
            )) +
          input(
            'folder',
            'Folder',
            a === 'folder' ? '' : b.folder,
            'text',
            'required list=folders',
          ) +
          '<datalist id="folders">' +
          [...db.boards.map((x) => x.folder), ...db.folders]
            .map((f) => '<option>' + esc(f) + '</option>')
            .join('') +
          '</datalist>',
        (p) => {
          checkpoint()
          if (a === 'folder') {
            db.folders.push(p.folder)
            nav()
          } else if (a === 'rename') {
            for (let page of db.boards)
              for (let n of page.nodes)
                if (n.kind === 'note')
                  n.text = n.text.replaceAll(
                    '[[' + b.title + ']]',
                    '[[' + p.title + ']]',
                  )
            Object.assign(b, p)
            render()
          } else {
            let x = board(p.title, p.folder)
            db.boards.push(x)
            open(x)
          }
          changed()
        },
      )
      break
    case 'folderToggle':
      expanded[v] = !expanded[v]
      nav()
      break
    case 'star':
      checkpoint()
      b.star = !b.star
      nav()
      changed()
      break
    case 'import': {
      let picker = document.createElement('input')
      picker.type = 'file'
      picker.multiple = true
      picker.onchange = () => importFiles(picker.files)
      picker.click()
      break
    }
    case 'file':
      download(nodeText(n), 'txt', n.title)
      break
    case 'settings':
      settings()
      break
    case 'search':
      search()
      break
    case 'graph':
      network()
      break
    case 'help':
      popup(
        'Shortcuts',
        '<p>V • Select　 H • Pan　 C • Connect</p><p>N • Note　 F • Function　 E • Equation</p><p>0 • Fit　 Delete • Remove　 Enter • Edit</p><p>Ctrl O • Import　 Ctrl K • Search　 Ctrl Z / Ctrl Shift Z • Undo / Redo</p><p>Double-click a node to edit. Drag from its right port to link. Drag a dot to reconnect or pin it to a side. Shift-drag the middle to bend a wire. Drag a bend to move it. Pull an unmarked segment away to disconnect, or right-click for options. Escape cancels.</p><p>Use names like gain and rate in the equation. Fill in their values under Variables and save to create connected sliders. Click an input to choose a slider or create one. Drag from a slider’s + to any input.</p><p>Scroll to zoom the board. Ctrl-scroll over a plot to zoom it. Drag a plot to pan or rotate. Right-click a card to edit it.</p>',
      )
      break
    case 'add':
      popup(
        'Add node',
        '<div class="library">' +
          Object.entries(types)
            .filter(([k]) =>
              builder
                ? builderKinds.includes(k)
                : !['inlet', 'outlet'].includes(k),
            )
            .map(
              ([k, [ic, name, col]]) =>
                '<div style="--color:' +
                col +
                '">' +
                btn('insert:' + k, ic, name) +
                '</div>',
            )
            .join('') +
          '</div>' +
          (!builder && db.blocks?.length
            ? '<h3>Saved blocks</h3><div class="library">' +
              db.blocks
                .map((g) => btn('reuse:' + g.id, 'Boxes', g.title))
                .join('') +
              '</div>'
            : ''),
      )
      break
    case 'insert': {
      if (v === 'custom') return beginBlock()
      if (builder && !origin) {
        const center = coords(stage.clientWidth / 2, stage.clientHeight / 2)
        const w = types[v][4],
          h = types[v][5]
        let x = center.x - w / 2,
          y = center.y - h / 2
        if (v === 'inlet') x = Math.min(...b.nodes.map((n) => n.x), x)
        if (v === 'outlet')
          x = Math.max(...b.nodes.map((n) => n.x + n.w - w), x)
        while (
          b.nodes.some(
            (n) =>
              x < n.x + n.w + 20 &&
              x + w + 20 > n.x &&
              y < n.y + n.h + 20 &&
              y + h + 20 > n.y,
          )
        )
          y += h + 28
        origin = { x, y }
      }
      const created = add(
        v,
        origin?.x,
        origin?.y,
        v === 'function' ? { text: 'sin(x)' } : {},
      )
      origin = null
      if (builder) fit()
      if (['function', 'surface', 'inlet', 'outlet'].includes(v)) edit(created)
      break
    }
    case 'edit':
      if (n) {
        if (!event) {
          const rect = card(n)?.getBoundingClientRect()
          if (rect) anchorPoint = { x: rect.x + rect.width / 2, y: rect.y + 25 }
        }
        edit(n)
      }
      break
    case 'options':
      nodeMenu(event, n)
      break
    case 'equalaxes': {
      const canvas = $('canvas', card(n))
      checkpoint()
      rememberSize(n, canvas)
      const { sx, sy } = plotView(n, canvas)
      n.zoomY = ((n.zoomY || 1) * sx) / sy
      paint(n)
      changed()
      break
    }
    case 'homeplot':
      checkpoint()
      for (const field of [
        'offset',
        'center',
        'magnify',
        'zoomX',
        'zoomY',
        'plotWidth',
        'plotHeight',
        'angle',
        'tilt',
      ])
        delete n[field]
      changed()
      render()
      break
    case 'select-all':
      setSelection(new Set(b.nodes.map((node) => node.id)))
      break
    case 'clipboard-copy':
    case 'clipboard-cut':
      if (selection.size) {
        graphClipboard = captureSelection(selection)
        if (a === 'clipboard-cut') remove(selected())
        else
          toast(
            'Copied ' +
              selection.size +
              (selection.size === 1 ? ' node' : ' nodes'),
          )
      }
      break
    case 'clipboard-paste':
      pasteSelection(
        graphClipboard,
        event?.type === 'contextmenu' ? wirePoint(event) : null,
      )
      break
    case 'copy':
      if (n)
        pasteSelection(
          captureSelection(selection.has(n.id) ? selection : new Set([n.id])),
        )
      break
    case 'delete':
      remove(n)
      break
    case 'generate':
      makeSliders(
        n,
        slotsFor(b, n)
          .filter((s) => !s.source && !s.call)
          .map((s) => s.name),
      )
      break
    case 'task':
      checkpoint()
      n.text = n.text
        .split('\n')
        .map((l, i) =>
          i === +v
            ? { 'To do': 'Doing', Doing: 'Done', Done: 'To do' }[
                l.split('|')[0]
              ] + l.slice(l.indexOf('|'))
            : l,
        )
        .join('\n')
      changed()
      render()
      break
    case 'run':
      run(n)
      break
    case 'latex': {
      let t = $('textarea', dlg),
        i = t.selectionStart,
        p = t.value.slice(0, i).match(/[a-z]*$/i)[0]
      t.setRangeText(v, i - p.length, i, 'end')
      t.focus()
      t.dispatchEvent(new Event('input'))
      break
    }
    case 'math': {
      let mf = $('math-field:not([hidden])', dlg),
        t = $('textarea', dlg),
        s = mathTools[v][1]
      dlg.dataset.modified = 'true'
      if (mf) {
        mf.focus()
        mf.insert(s)
        t.value = mf.value
      } else {
        let code = s.replaceAll(/#(0|\?)/g, '{}')
        t.setRangeText(
          $('[name=text]').closest('label').textContent.startsWith('Markdown')
            ? '$' + code + '$'
            : code,
          t.selectionStart,
          t.selectionEnd,
          'end',
        )
        t.focus()
      }
      break
    }
    case 'suggest': {
      let t = $('textarea', dlg),
        i = t.selectionStart,
        p = t.value.slice(0, i).match(/[a-z]*$/i)[0]
      t.setRangeText(v + (v === 'pi' ? '' : '()'), i - p.length, i, 'end')
      t.focus()
      if (v !== 'pi') t.selectionEnd = t.selectionStart -= 1
      t.dispatchEvent(new Event('input', { bubbles: true }))
      break
    }
    case 'select':
    case 'pan':
    case 'link':
      tool = a
      link = null
      if (mode !== 'canvas') {
        mode = 'canvas'
        render()
      }
      toolbar()
      if (a === 'link') toast('Select a source, then a destination')
      break
    case 'fit':
      fit()
      break
    case 'plus':
    case 'minus':
    case 'reset':
      zoom(a === 'reset' ? 1 / view.z : a === 'plus' ? 1.2 : 1 / 1.2)
      break
    case 'undo':
    case 'redo':
      undo(a === 'undo')
      break
    case 'enlarge':
      mode = 'canvas'
      render()
      fit([n])
      zoom(1.45)
      break
    case 'toggle-bool': {
      checkpoint()
      n.value = Number(!n.value)
      const toggle = $('[data-act=toggle-bool]', card(n))
      toggle.textContent = n.value ? 'True' : 'False'
      toggle.setAttribute('aria-pressed', String(Boolean(n.value)))
      refresh()
      changed()
      break
    }
    case 'tone-enable':
      tonePlayer
        .enable()
        .then(syncDevices)
        .catch((err) => toast('Could not enable audio: ' + err.message))
      break
    case 'tone-mute':
      checkpoint()
      n.muted = !n.muted
      changed()
      syncDevices()
      break
    case 'spin':
      if (anim.has(n.id)) anim.delete(n.id)
      else anim.add(n.id)
      event.target.closest('button').innerHTML = icon(
        anim.has(n.id) ? 'Pause' : 'Play',
      )
      break
    case 'export':
      popup(
        'Export canvas',
        '<div class="library">' +
          [
            'PNG',
            'SVG',
            'PDF',
            'Markdown',
            'JSON',
            'CSV',
            'HTML',
            'OBJ',
            'glTF',
            'GIF',
            'WebM',
          ]
            .map((t) => btn('download:' + t, 'Download', t))
            .join('') +
          '</div><p>3D and animation formats use the selected or first surface. CSV uses a table or node list.</p>',
      )
      break
    case 'download':
      exportFile(v).catch((e) => toast(e.message))
      break
  }
}
const at = (e) => find(e.target.closest('[data-id]')?.dataset.id)
document.onclick = (e) => {
  let act = e.target.closest('[data-act]')?.dataset.act
  if (mode === 'page' && e.target.closest('[data-slot]'))
    picker(at(e), e.target.closest('[data-slot]').dataset.slot)
  if (act) action(act, at(e) || selected(), e)
  if (e.target === dlg && dlg.matches(':modal')) closePanel()
}
dlg.onclose = () => {
  if (!dlg.open) {
    origin = null
    delete dlg.dataset.editing
  }
}
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!dlg.contains(e.target) && !menu.contains(e.target))
      anchorPoint = { x: e.clientX, y: e.clientY }
    if (
      !dlg.open ||
      dlg.matches(':modal') ||
      dlg.contains(e.target) ||
      e.target.closest('math-field,.ML__keyboard,#preferences')
    )
      return
    if (activePlot) {
      // Keep linked sliders and plots usable while editing.
      if (
        e.target.closest('article') &&
        !e.target.closest(
          '[data-act], [data-slot], [data-socket], .port, [data-edge]',
        ) &&
        e.button !== 2
      )
        return
    }
    if (dlg.dataset.editing) {
      if (dlg.dataset.modified === 'true') {
        $('form', dlg).requestSubmit()
        if (dlg.open) {
          e.preventDefault()
          e.stopPropagation()
          return
        }
      } else closePanel()
    } else closePanel()
  },
  true,
)
dlg.addEventListener('input', () => {
  dlg.dataset.modified = 'true'
})

async function importFiles(files) {
  if (builder) return
  for (let file of files) {
    if (file.size > 2000000) {
      toast('Text import limit is 2 MB per file')
      continue
    }
    let text = await file.text()
    if (text.includes('\0')) {
      toast('Skipped a binary file')
      continue
    }
    let n = node(
      file.name.endsWith('.csv') ? 'table' : 'note',
      0,
      0,
      file.name,
      text,
      { w: 560, h: 380 },
    )
    let page = board(file.name, b.folder, [n])
    checkpoint()
    db.boards.push(page)
    open(page)
    changed()
  }
}
stage.ondragover = (e) => e.preventDefault()
stage.ondrop = (e) => {
  e.preventDefault()
  importFiles(e.dataTransfer.files)
}
stage.ondblclick = (e) => {
  if (activePlot) return
  anchorPoint = { x: e.clientX, y: e.clientY }
  let n = at(e)
  if (e.target.closest('button,input,select,textarea,td,[data-edge],.port'))
    return
  if (n) edit(n)
  else if (mode === 'canvas') {
    origin = coords(e.clientX - stage.offsetLeft, e.clientY - stage.offsetTop)
    action('add')
  }
}
stage.oncontextmenu = (e) => {
  if (e.target.closest('textarea,td')) return
  e.preventDefault()
  const hit = e.target.closest('[data-edge]')
  if (hit) return wireMenu(e, +hit.dataset.edge)
  let n = at(e)
  if (n) nodeMenu(e, n)
  else if (mode === 'canvas' && graphClipboard) {
    hideMenu()
    menu.innerHTML =
      btn('clipboard-paste', 'ClipboardPaste', 'Paste') +
      btn('add', 'Plus', 'Add node')
    menu.hidden = false
    menu.style.left =
      Math.min(e.clientX, innerWidth - menu.offsetWidth - 8) + 'px'
    menu.style.top =
      Math.min(e.clientY, innerHeight - menu.offsetHeight - 8) + 'px'
    menu.onclick = (ev) => {
      const act = ev.target.closest('button')?.dataset.act
      if (!act) return
      ev.stopPropagation()
      hideMenu()
      if (act === 'clipboard-paste') action(act, null, e)
      else {
        origin = wirePoint(e)
        action('add')
      }
    }
  } else stage.ondblclick(e)
}
function rememberSize(n, c) {
  if (!c?.clientWidth || !c.clientHeight) return
  n.plotWidth ??= c.clientWidth
  n.plotHeight ??= c.clientHeight
}
let wheelNode,
  wheelAxis,
  wheelTime = 0
stage.onwheel = (e) => {
  if (drag?.type === 'marquee') {
    e.preventDefault()
    return
  }
  const plot = e.target.closest(
    'article.function canvas,article.surface canvas',
  )
  if (e.ctrlKey && plot) {
    e.preventDefault()
    if (drag) return
    let n = at(e),
      now = performance.now()
    const axis = n.kind === 'function' ? axisAt(n, plot, e) : ''
    if (wheelNode !== n || wheelAxis !== axis || now - wheelTime > 350)
      checkpoint()
    wheelNode = n
    wheelTime = now
    wheelAxis = axis
    const key = axis === 'x' ? 'zoomX' : axis === 'y' ? 'zoomY' : 'magnify'
    const old = n[key] || 1
    const next = Math.max(
      0.1,
      Math.min(
        n.kind === 'function' ? 500 : 12,
        old * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.04 : 0.0017)),
      ),
    )
    if (n.kind === 'function') {
      const box = plot.getBoundingClientRect(),
        { range, vertical } = plotView(n, plot)
      const delta = 1 - old / next
      if (axis !== 'y')
        n.offset =
          (n.offset || 0) +
          ((2 * (e.clientX - box.left)) / box.width - 1) * range * delta
      if (axis !== 'x')
        n.center =
          (n.center || 0) +
          (1 - (2 * (e.clientY - box.top)) / box.height) * vertical * delta
      plot.dataset.axis = axis
    }
    n[key] = next
    paint(n)
    changed()
    return
  }
  if (drag?.type === 'wire') {
    e.preventDefault()
    return
  }
  hideMenu()
  if (
    mode !== 'canvas' ||
    (e.target.closest('.note .body, .table .body') &&
      e.target.closest('.body').scrollHeight >
        e.target.closest('.body').clientHeight)
  )
    return
  e.preventDefault()
  zoom(
    Math.exp(-e.deltaY * 0.0014 * pref.wheel),
    e.clientX - stage.offsetLeft,
    e.clientY - stage.offsetTop,
  )
}
function clearTrace() {
  $$('.traced').forEach((el) => el.classList.remove('traced'))
}
stage.addEventListener('pointerout', (e) => {
  if (e.target.closest('[data-edge],[data-slot]')) clearTrace()
})
stage.onpointerover = (e) => {
  if (pref.trace && !drag && mode === 'canvas') {
    let el = e.target.closest('[data-edge],[data-slot]')
    if (el) {
      let edge =
        el.dataset.edge != null
          ? b.edges[el.dataset.edge]
          : models.get(at(e).id).slots.find((s) => s.name === el.dataset.slot)
              ?.edge
      if (edge) {
        let i = b.edges.indexOf(edge)
        $$('[data-edge="' + i + '"]').forEach((t) => t.classList.add('traced'))
        card(find(edge[0])).classList.add('traced')
        for (let chip of $$('[data-slot]', card(find(edge[1]))))
          if (chip.dataset.slot === edge[2]) chip.classList.add('traced')
      }
    }
  }
  if (e.target.matches('article.function canvas')) {
    const canvas = e.target
    canvas.onpointerleave = () => {
      const label = canvas.closest('article')?.querySelector('.plotfoot')
      if (label) label.childNodes[1].textContent = '2D graph'
      if (canvas.dataset.axis && canvas.isConnected) {
        delete canvas.dataset.axis
        paint(at(e))
      }
    }
  }
}
stage.onpointermove = (e) => {
  if (drag || !e.target.matches('article.function canvas')) return
  const n = at(e),
    c = e.target,
    r = c.getBoundingClientRect(),
    { range, vertical } = plotView(n, c)
  const axis = axisAt(n, c, e)
  if ((c.dataset.axis || '') !== axis) {
    c.dataset.axis = axis
    paint(n)
  }
  const x = (n.offset || 0) + range * ((2 * (e.clientX - r.left)) / r.width - 1)
  const y = models.get(n.id).implicit
    ? (n.center || 0) + vertical * (1 - (2 * (e.clientY - r.top)) / r.height)
    : models.get(n.id).fn(x)
  $('.plotfoot', card(n)).childNodes[1].textContent = axis
    ? 'Zoom ' + axis.toUpperCase() + ' · Ctrl + wheel'
    : 'x ' + x.toFixed(2) + '    y ' + Number(y).toFixed(3)
}
stage.onpointerdown = (e) => {
  if (document.activeElement?.closest('#preferences'))
    document.activeElement.blur()
  if (drag?.type === 'wire') return
  if (e.button === 0 && mode === 'canvas') {
    let hit = e.target.closest('[data-edge]'),
      chip = e.target.closest('[data-slot],[data-socket]')
    if (hit)
      return startWire(e, b.edges[+hit.dataset.edge], +(hit.dataset.end ?? 2))
    if (chip) {
      if (tool === 'link' && link) {
        connect(link, at(e).id, chip.dataset.slot || chip.dataset.socket)
        action('select')
        return
      }
      return startWire(
        e,
        null,
        0,
        at(e),
        chip.dataset.slot || chip.dataset.socket,
      )
    }
    if (e.target.closest('[data-output]')) return startWire(e, null, 1, at(e))
    if (e.target.closest('.port')) return startWire(e, null, 1, at(e))
  }
  if (
    e.target.matches('input[type=range]') &&
    document.activeElement === e.target
  )
    checkpoint()
  if (
    e.button === 2 ||
    e.target.closest('button,textarea,input,select,td,[data-act]')
  )
    return
  let n = at(e)
  if (mode === 'canvas' && tool === 'select' && e.button === 0) {
    if (!n) {
      const box = document.createElement('div')
      box.className = 'marquee'
      box.hidden = true
      stage.append(box)
      drag = {
        type: 'marquee',
        box,
        x: e.clientX,
        y: e.clientY,
        base: selection,
        additive: e.shiftKey,
      }
      e.preventDefault()
      return
    }
    if (e.shiftKey) {
      const ids = new Set(selection)
      if (ids.has(n.id)) ids.delete(n.id)
      else ids.add(n.id)
      setSelection(ids)
      e.preventDefault()
      return
    }
    if (!selection.has(n.id)) select(n.id)
    else sel = n.id
  } else select(n?.id)
  if (tool === 'link' && n) {
    if (link) {
      connect(link, n.id)
      action('select')
    } else link = n.id
    return
  }
  let canvas = e.target.closest('canvas')
  let type =
    tool === 'pan' || !n || e.button === 1
      ? 'pan'
      : e.target.closest('.resize')
        ? 'resize'
        : canvas && ['surface', 'function', 'drawing'].includes(n.kind)
          ? n.kind
          : 'move'
  if (type === 'surface' && anim.has(n.id)) {
    anim.delete(n.id)
    n.angle = (n.angle ?? 0.58) + performance.now() * 0.00072 * pref.speed
    $('[data-act=spin]', card(n)).innerHTML = icon('Play')
  }
  if (mode !== 'canvas' && !canvas) return
  e.preventDefault()
  drag = {
    x: e.clientX,
    y: e.clientY,
    n,
    type,
    canvas,
    init: { ...(type === 'pan' ? view : n) },
    members:
      type === 'move'
        ? b.nodes.filter((m) => selection.has(m.id)).map((m) => [m, m.x, m.y])
        : [],
    bends:
      type === 'move'
        ? b.edges
            .filter(
              (edge) =>
                edge[5] && selection.has(edge[0]) && selection.has(edge[1]),
            )
            .map((edge) => [edge, edge[5]])
        : [],
    narrowSelection: type === 'move' && selection.size > 1,
  }
  if (type === 'drawing') {
    checkpoint()
    drag.started = true
    ;(n.paths ??= []).push([])
    window.onpointermove(e)
  }
}
window.onpointermove = (e) => {
  if (!drag) return
  if (drag.type === 'wire') {
    if (e.pointerId === drag.id) previewWire(e)
    return
  }
  if (drag.type === 'marquee') {
    const { box, base, additive, x, y } = drag
    if (!drag.started && Math.hypot(e.clientX - x, e.clientY - y) < 4) return
    drag.started = true
    const rect = stage.getBoundingClientRect()
    const left = Math.min(x, e.clientX) - rect.left,
      top = Math.min(y, e.clientY) - rect.top
    const right = Math.max(x, e.clientX) - rect.left,
      bottom = Math.max(y, e.clientY) - rect.top
    box.hidden = false
    Object.assign(box.style, {
      left: left + 'px',
      top: top + 'px',
      width: right - left + 'px',
      height: bottom - top + 'px',
    })
    const start = coords(left, top),
      end = coords(right, bottom)
    const ids = new Set(additive ? base : [])
    for (const n of b.nodes) {
      if (
        n.x < end.x &&
        n.x + n.w > start.x &&
        n.y < end.y &&
        n.y + n.h > start.y
      )
        ids.add(n.id)
    }
    setSelection(ids)
    return
  }
  let { n, type, init, canvas } = drag,
    z = mode === 'canvas' ? view.z : 1,
    dx = (e.clientX - drag.x) / z,
    dy = (e.clientY - drag.y) / z
  if (!drag.started && Math.hypot(dx, dy) < 2) return
  if (type === 'pan') {
    view.x = init.x + dx * z
    view.y = init.y + dy * z
    transform()
    return
  }
  if (!drag.started) {
    checkpoint()
    drag.started = true
  }
  let el = card(n)
  if (type === 'surface') {
    n.angle =
      (init.angle ?? 0.58) - (dx * pref.orbitSpeed) / (100 * (n.magnify || 1))
    n.tilt = Math.max(
      -1.5,
      Math.min(
        1.5,
        (init.tilt ?? 0.53) + (dy * pref.orbitSpeed) / (100 * (n.magnify || 1)),
      ),
    )
    paint(n)
  } else if (type === 'function') {
    const { sx, sy } = plotView(n, canvas)
    delete canvas.dataset.axis
    n.offset = (init.offset || 0) - dx / sx
    n.center = (init.center || 0) + dy / sy
    paint(n)
  } else if (type === 'drawing') {
    let r = canvas.getBoundingClientRect()
    n.paths.at(-1).push([(e.clientX - r.left) / z, (e.clientY - r.top) / z])
    paint(n)
  } else if (type === 'resize') {
    const plot = isPlot(n),
      c = plot && $('canvas', el)
    if (plot) rememberSize(n, c)
    n.w = Math.max(plot ? 245 : 180, init.w + dx)
    n.h = Math.max(c ? el.offsetHeight - c.clientHeight + 55 : 108, init.h + dy)
    if (n.kind === 'oscillator' || n.kind === 'operation') {
      n.w = Math.max(n.w, 225)
      n.h = Math.max(n.h, n.kind === 'oscillator' ? 185 : 176)
    }
    if (n.kind === 'variable') {
      n.w = Math.max(110, init.w + ((dx + (dy * 2) / 3) * 9) / 13)
      n.h = 2 + ((n.w - 2) * 2) / 3
      el.style.setProperty('--scale', (n.w - 2) / 216)
    }
    el.style.width = n.w + 'px'
    el.style.height = n.h + 'px'
    paint(n)
    wires()
  } else {
    let snap = (v) => (pref.snap ? Math.round(v / pref.grid) * pref.grid : v)
    const shiftX = snap(init.x + dx) - init.x,
      shiftY = snap(init.y + dy) - init.y
    for (const [member, x, y] of drag.members) {
      member.x = x + shiftX
      member.y = y + shiftY
      const element = card(member)
      element.style.left = member.x + 'px'
      element.style.top = member.y + 'px'
    }
    for (const [edge, points] of drag.bends)
      edge[5] = points.map(([x, y]) => [x + shiftX, y + shiftY])
    wires()
  }
  changed()
}
window.onpointerup = (e) => {
  if (drag?.type === 'wire') {
    if (e.pointerId === drag.id) finishWire(e)
    return
  }
  if (drag?.type === 'marquee') {
    drag.box.remove()
    if (!drag.started && !drag.additive) select(null)
  } else if (drag?.narrowSelection && !drag.started) select(drag.n.id)
  drag = null
}
stage.onfocusin = (e) => {
  if (e.target.matches('textarea,input,td,select')) checkpoint()
  if (e.target.dataset.cell) {
    let [i, j] = e.target.dataset.cell.split(','),
      raw = at(e).text.split('\n')[i]?.split(',')[j]
    if (raw?.startsWith('=')) e.target.textContent = raw
  }
}
stage.onfocusout = (e) => {
  if (e.target.dataset.operand && at(e))
    e.target.value = at(e)[e.target.dataset.operand]
  if (e.target.matches('textarea') && at(e)) prune(b, at(e))
  if (e.target.dataset.cell && at(e)) {
    let [i, j] = e.target.dataset.cell.split(',')
    e.target.textContent = sheet(at(e).text)[i]?.[j] || ''
  }
}
stage.oninput = (e) => {
  let n = at(e),
    el = e.target
  if (!n) return
  if (el.dataset.truth) {
    const key = el.dataset.truth
    if (n.kind === 'boolean') n[key] = Number(el.value === 'true')
    else n[key] = el.value === 'number' ? Number(n[key]) : el.value === 'true'
    refresh()
    if (n.kind === 'condition') {
      const row = el.closest('.operand')
      const oldInput = $('[data-operand]', row)
      if (el.value === 'number' && !oldInput) {
        const template = document.createElement('template')
        template.innerHTML = operandControl(n, key)
        row.append(template.content.querySelector('input'))
        $('input', row).focus()
        $('input', row).select()
      } else if (el.value !== 'number') oldInput?.remove()
    }
    changed()
    return
  }
  if (
    el.hasAttribute('data-operator') ||
    el.dataset.operand ||
    el.dataset.logic
  ) {
    if (el.dataset.operand) {
      if (!Number.isFinite(el.valueAsNumber) || !el.validity.valid) return
      if (
        el.dataset.operand === 'seconds' &&
        el.valueAsNumber === 0 &&
        needsWait(n)
      ) {
        el.value = n.seconds
        toast('Keep this Wait above zero to preserve the feedback loop')
        return
      }
      if (n.kind === 'inlet') sliderValue(n, el.valueAsNumber)
      else n[el.dataset.operand] = el.valueAsNumber
    } else if (el.dataset.logic) n[el.dataset.logic] = el.value
    else n.op = el.value
    refresh()
    activePlot?.sync(n.id)
    changed()
    return
  }
  if (el.type === 'range') {
    n.value = +el.value
    refresh()
    activePlot?.sync(n.id)
  } else if (el.dataset.cell) {
    let [i, j] = el.dataset.cell.split(','),
      rows = n.text.split('\n'),
      row = rows[i].split(',')
    row[j] = el.innerText
    rows[i] = row.join(',')
    n.text = rows.join('\n')
    refresh()
  } else n.text = el.value
  if (el.type === 'range')
    for (let h of $$('.handle[data-edge]'))
      h.title =
        wireTitle(b.edges[h.dataset.edge]) + ' · Drag to move or reconnect'
  changed()
}
window.onkeydown = (e) => {
  if (drag?.type === 'marquee' && e.key === 'Escape') {
    cancelMarquee()
    e.preventDefault()
    return
  }
  if (
    builder &&
    !dlg.open &&
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === 's'
  ) {
    e.preventDefault()
    finishBlock(true)
    return
  }
  if (drag?.type === 'wire') {
    if (e.key === 'Escape') cancelWire()
    e.preventDefault()
    return
  }
  if (!menu.hidden) {
    const items = $$('button', menu)
    if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      const current = items.indexOf(document.activeElement)
      const next =
        e.key === 'ArrowDown'
          ? current + 1
          : (current < 0 ? items.length : current) - 1
      items[(next + items.length) % items.length]?.focus()
      return
    }
    if (e.key === 'Enter' && items.includes(document.activeElement)) {
      e.preventDefault()
      document.activeElement.click()
      return
    }
    if (menu.querySelector('[data-choice]')) {
      e.preventDefault()
      hideMenu()
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      if (menu.dataset.index == null) {
        hideMenu()
        remove(selected())
      } else unlink(+menu.dataset.index)
      return
    }
    hideMenu()
    if (e.key === 'Escape') return
  }
  if (dlg.open && !dlg.matches(':modal')) {
    if (e.key === 'Escape') {
      e.preventDefault()
      closePanel()
    }
    if (
      (e.ctrlKey || e.metaKey) &&
      ['s', 'Enter'].includes(e.key) &&
      dlg.dataset.editing
    ) {
      e.preventDefault()
      $('form', dlg).requestSubmit()
    }
    return
  }
  if (!dlg.open && e.key === 'Escape' && $('#preferences')) {
    $('#preferences .back').click()
    return
  }
  if (
    dlg.open ||
    e.target.closest('textarea,input,select,td,math-field,[contenteditable]')
  )
    return
  if (mode === 'canvas' && (e.ctrlKey || e.metaKey)) {
    const act = {
      a: 'select-all',
      c: 'clipboard-copy',
      x: 'clipboard-cut',
      v: 'clipboard-paste',
    }[e.key.toLowerCase()]
    if (act) {
      e.preventDefault()
      action(act)
      return
    }
  }
  if (e.key === 'Escape' && mode === 'canvas') select(null)
  let k = e.key.toLowerCase(),
    a =
      e.ctrlKey || e.metaKey
        ? {
            z: e.shiftKey ? 'redo' : 'undo',
            y: 'redo',
            k: 'search',
            o: 'import',
            n: 'new',
            s: 'save',
            '?': 'help',
          }[k]
        : {
            v: 'select',
            c: 'link',
            h: 'pan',
            n: 'insert:note',
            f: 'insert:function',
            e: 'insert:equation',
            0: 'fit',
            delete: 'delete',
            enter: 'edit',
            f1: 'help',
            '?': 'help',
            escape: 'select',
          }[k]
  if (a) {
    e.preventDefault()
    if (a.startsWith('insert:') || a === 'search')
      anchorPoint = { x: innerWidth / 2, y: innerHeight / 3 }
    if (a === 'save') builder ? finishBlock(true) : save()
    else action(a)
  }
}
window.onresize = () => {
  keepEditorVisible()
  if (b && mode === 'canvas') fit()
}
function needsWait(n) {
  return b.edges.some(
    (edge) =>
      edge[1] === n.id &&
      edge[2] &&
      instantCycle(b, edge[0], n.id, [edge], n.id),
  )
}
function outputOptions(n, p) {
  if (n.kind === 'bool' && Number.isFinite(p.value))
    n.value = Number(Boolean(p.value))
  if (
    n.kind === 'wait' &&
    Number.isFinite(p.seconds) &&
    p.seconds >= 0 &&
    p.seconds <= maxWaitSeconds &&
    (p.seconds > 0 || !needsWait(n))
  )
    n.seconds = p.seconds
  if (n.kind === 'oscillator') {
    if ((p.min ?? n.min) < (p.max ?? n.max)) {
      if (Number.isFinite(p.min)) n.min = p.min
      if (Number.isFinite(p.max)) n.max = p.max
    }
    if (Number.isFinite(p.rate) && p.rate >= 0) n.rate = p.rate
    if (['linear', 'pendulum'].includes(p.motion)) n.motion = p.motion
  }
  if (n.kind === 'operation') {
    if (Object.hasOwn(operations, p.op)) n.op = p.op
    for (const key of ['A', 'B']) if (Number.isFinite(p[key])) n[key] = p[key]
  }
  if (n.kind === 'condition') {
    if (Object.hasOwn(comparisons, p.test)) n.test = p.test
    for (const key of ['A', 'B', 'Then', 'Else'])
      if (Number.isFinite(p[key])) n[key] = p[key]
  }
  if (n.kind === 'boolean') {
    if (Object.hasOwn(gates, p.gate)) n.gate = p.gate
    for (const key of ['A', 'B']) if (Number.isFinite(p[key])) n[key] = p[key]
  }
  if (isDevice(n)) {
    for (const key of Object.keys(deviceFields[n.kind]))
      if (Number.isFinite(p[key])) n[key] = p[key]
    if (n.kind === 'tone') {
      if (Object.hasOwn(waveforms, p.waveform)) n.waveform = p.waveform
      if (typeof p.muted === 'boolean') n.muted = p.muted
    }
  }
  if (n.kind === 'transform' && Object.hasOwn(transforms, p.fnName))
    n.fnName = p.fnName
  if (isPlot(n))
    for (const k of ['sampleX', 'sampleY', 'outputIndex'])
      if (Number.isFinite(p[k]))
        n[k] = k === 'outputIndex' ? Math.max(0, Math.floor(p[k])) : p[k]
  if (metrics[n.kind] && Object.hasOwn(metrics[n.kind], p.metric))
    n.metric = p.metric
}
async function agentAction(e) {
  let { key, name, arguments: p = {} } = JSON.parse(e.data),
    result
  try {
    let n = find(p.id),
      x = p.x,
      y = p.y
    if (builder && name !== 'inspect') throw Error('Block editor open')
    if (name === 'open') {
      if (dlg.open || $('#preferences') || drag || !agent)
        throw Error('Window busy')
      let page = db.boards.find((x) => x.id === p.id)
      if (!page) throw Error('Unknown page')
      open(page)
    } else if (name !== 'inspect') {
      if (dlg.open || $('#preferences') || drag || mode !== 'canvas' || !agent)
        throw Error('Canvas unavailable')
      if (name === 'add') {
        if (
          !Object.hasOwn(types, p.kind) ||
          ['custom', 'inlet', 'outlet'].includes(p.kind)
        )
          throw Error('Unknown node kind')
        n = add(p.kind, x, y, p)
      }
      if (name !== 'point' && !n) throw Error('Unknown node')
      if (name === 'focus') {
        select(n.id)
        fit([n])
      }
      if (
        name === 'connect' &&
        !connect(p.id, p.target, p.input, null, [], false, p.output)
      )
        throw Error('Invalid connection')
      if (name === 'move' || name === 'edit') {
        checkpoint()
        for (let k of name === 'move' ? ['x', 'y'] : ['title', 'text', 'value'])
          if (typeof p[k] === typeof n[k]) n[k] = p[k]
        if (name === 'edit') {
          outputOptions(n, p)
          prune(b, n)
        }
        changed()
        render()
      }
      let rect = n && card(n).getBoundingClientRect(),
        pointer = $('#agent')
      pointer.style.display = 'block'
      pointer.style.left = (rect ? rect.x + rect.width / 2 : x) + 'px'
      pointer.style.top = (rect ? rect.y + 24 : y) + 'px'
      clearTimeout(pointer.timer)
      pointer.timer = setTimeout(
        () => (pointer.style.display = 'none'),
        pref.agentTime * 1000,
      )
    }
    result = {
      board: b,
      outputs: Object.fromEntries(
        [...models].map(([id, r]) => [
          id,
          {
            value: r.val,
            error: r.error,
            ports:
              r.outputs &&
              Object.fromEntries(
                ports(find(id), 'outlet').map((p) => [
                  p.title,
                  r.outputs.get(p.id)?.val,
                ]),
              ),
          },
        ]),
      ),
      pages: db.boards.map(({ title, id }) => ({ title, id })),
      view,
      mode,
      kinds: Object.keys(types),
      id: n?.id,
    }
  } catch (err) {
    result = { error: err.message }
  }
  await request('/reply', { key, result })
}
let lastTick = 0
function tick(t) {
  requestAnimationFrame(tick)
  if (!b || mode === 'source' || t - lastTick < 1000 / pref.fps - 1) return
  if (pref.running)
    simulationTime += Math.min(0.15, (t - lastTick) / 1000) * pref.simSpeed
  lastTick = t
  const previousErrors = new Map([...models].map(([id, r]) => [id, r.error]))
  stepModels(models, simulationTime)
  for (const [id, r] of models) {
    if (!r.dynamic && !anim.has(id)) continue
    const n = find(id),
      el = n && card(n)
    if (!el) continue
    if (r.dynamic && r.update) {
      if (
        previousErrors.get(id) !== r.error &&
        !logicKinds.includes(n.kind) &&
        !isDevice(n)
      )
        $('.body', el).innerHTML = body(n)
      if (logicKinds.includes(n.kind) || n.kind === 'oscillator')
        updateSignal(n, r, el)
      if (r.error) continue
      if (n.kind === 'custom')
        for (const output of $$('[data-output]', el))
          $('b', output).textContent = displayValue(
            n,
            false,
            output.dataset.output,
          )
      if (n.kind === 'outlet') $('.readout', el).textContent = displayValue(n)
      for (const chip of $$('.socket', el)) {
        const s = r.slots.find((s) => s.name === chip.dataset.slot)
        if (s?.source && !s.call && pref.values)
          $('span', chip).textContent =
            '= ' +
            (n.kind === 'wait' &&
            s.name === 'seconds' &&
            Number.isFinite(r.delaySeconds)
              ? +r.delaySeconds.toFixed(Math.max(3, pref.precision))
              : displayValue(s.source, false, s.edge?.[6]))
      }
      const value = $('.sampleValue', el) || $('.var b', el)
      if (value)
        value.textContent =
          n.kind === 'variable' ? displayValue(n) : sample(n, r)
      if (
        !value &&
        !isDevice(n) &&
        ![
          'drawing',
          'code',
          ...logicKinds,
          'outlet',
          'custom',
          'oscillator',
        ].includes(n.kind) &&
        !el.contains(document.activeElement)
      )
        $('.body', el).innerHTML = body(n)
      if ((isPlot(n) && !(pref.motion && anim.has(id))) || n.kind === 'drawing')
        paint(n)
    }
    let c = $('canvas', el)
    if (!c || r.error) continue
    if (pref.motion && anim.has(id))
      surface(
        c,
        r.fn,
        n,
        (n.angle ?? 0.58) + t * 0.00072 * pref.speed,
        curves(n, r),
        pref,
      )
    if (n.kind === 'physics') {
      let w = (c.width = c.clientWidth * 2),
        h = (c.height = c.clientHeight * 2),
        g = c.getContext('2d'),
        angle = r.angle,
        pivot = n.amplitude > 90 ? h / 2 : 12,
        length = Math.min(
          n.amplitude > 90 ? h * 0.4 : h * 0.74,
          (w / 2 - 21) /
            Math.sin(
              (Math.min(90, Math.max(1, n.amplitude ?? 18)) * Math.PI) / 180,
            ),
        ),
        x = w / 2 + Math.sin(angle) * length,
        y = pivot + Math.cos(angle) * length
      g.strokeStyle = g.fillStyle = hue(n)
      g.lineWidth = 3
      g.moveTo(w / 2, pivot)
      g.lineTo(x, y)
      g.stroke()
      g.beginPath()
      g.arc(x, y, 19, 0, 7)
      g.fill()
    }
  }
  syncDevices()
}
function nodeText(n) {
  if (n.kind === 'custom') return JSON.stringify(n.graph, null, 2)
  if (n.kind === 'oscillator')
    return (
      n.motion +
      ' · ' +
      n.min +
      ' to ' +
      n.max +
      ' · ' +
      (models.get(n.id).scope.speed ?? n.rate) +
      ' x/s'
    )
  if (n.kind === 'operation') {
    const r = models.get(n.id)
    return (
      (r.scope.A ?? n.A) +
      ' ' +
      operations[n.op][0] +
      ' ' +
      (r.scope.B ?? n.B) +
      ' = ' +
      displayValue(n)
    )
  }
  return n.text
}
function download(data, ext, title = b.title) {
  let a = document.createElement('a')
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]))
  a.download = title + '.' + ext
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
async function exportFile(kind) {
  let ext = kind.toLowerCase(),
    out = (data) => download(data, ext)
  if (ext === 'json') return out(JSON.stringify(b, null, 2))
  if (ext === 'markdown')
    return download(
      '# ' +
        b.title +
        '\n\n' +
        b.nodes
          .map(
            (n) =>
              '## ' +
              n.title +
              '\n\n' +
              (n.kind === 'equation'
                ? '$$' + n.text + '$$'
                : n.kind === 'variable'
                  ? n.text + ' = ' + n.value
                  : nodeText(n)),
          )
          .join('\n\n'),
      'md',
    )
  if (ext === 'csv')
    return out(
      b.nodes.find((n) => n.kind === 'table')?.text ||
        'Title,Type,Content\n' +
          b.nodes
            .map((n) =>
              [n.title, n.kind, nodeText(n)]
                .map((s) => '"' + s.replaceAll('"', '""') + '"')
                .join(','),
            )
            .join('\n'),
    )
  if (ext === 'html') {
    if (offline) throw Error('Export HTML from Axiom')
    let [html, css, js] = await Promise.all(
      ['index.html', 'app.css', 'app.js'].map((u) =>
        fetch(u).then((r) => r.text()),
      ),
    )
    return out(
      html
        .replace('<link rel="icon" href="axiom.svg">', '')
        .replace(
          '<link rel="stylesheet" href="app.css">',
          () => '<style>' + css + '</style>',
        )
        .replace(
          '<script src="app.js"></script>',
          () =>
            '<script>window.AXIOM_SNAPSHOT=' +
            JSON.stringify({ boards: [b], folders: [] }).replaceAll(
              '<',
              '\\u003c',
            ) +
            ';<\/script><script>' +
            js.replace(/<\/script/gi, '<\\/script') +
            '<\/script>',
        ),
    )
  }
  if (mode !== 'canvas') {
    mode = 'canvas'
    render(true)
  }
  if (['png', 'pdf', 'svg'].includes(ext)) {
    let r = bounds(),
      opts = {
        width: Math.ceil(r.w + 96),
        height: Math.ceil(r.h + 96),
        backgroundColor: getComputedStyle(stage).backgroundColor,
        style: {
          transform: 'translate(' + (48 - r.x) + 'px,' + (48 - r.y) + 'px)',
        },
        filter: (el) =>
          !el.classList?.contains('resize') && !el.classList?.contains('port'),
        pixelRatio: 2,
      }
    select(null)
    let c
    document.body.classList.add('still')
    try {
      if (ext === 'svg')
        return out(await (await fetch(await toSvg($('#world'), opts))).blob())
      c = await toCanvas($('#world'), opts)
    } finally {
      apply()
    }
    if (ext === 'pdf') {
      let { jsPDF } = await import('jspdf'),
        pdf = new jsPDF({
          orientation: c.width > c.height ? 'l' : 'p',
          unit: 'px',
          format: [c.width, c.height],
        })
      pdf.addImage(c, 'PNG', 0, 0, c.width, c.height)
      return out(pdf.output('blob'))
    }
    return c.toBlob(out)
  }
  let n =
    selected()?.kind === 'surface'
      ? selected()
      : b.nodes.find((n) => n.kind === 'surface')
  if (!n) throw Error('Add a 3D surface first')
  let fn = models.get(n.id).fn,
    { v, f } = mesh(fn, 48, n.range)
  if (ext === 'obj')
    return out(
      v
        .map((p) => 'v ' + p.join(' '))
        .concat(f.map((p) => 'f ' + p.map((i) => i + 1).join(' ')))
        .join('\n'),
    )
  if (ext === 'gltf') {
    let vertices = new Float32Array(v.flat()),
      indices = new Uint16Array(f.flat()),
      buf = await new Blob([vertices, indices]).arrayBuffer(),
      uri = await new Promise((resolve) => {
        let r = new FileReader()
        r.onload = () => resolve(r.result)
        r.readAsDataURL(new Blob([buf], { type: 'application/octet-stream' }))
      })
    return out(
      JSON.stringify({
        asset: { version: '2.0' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [
          {
            primitives: [
              { attributes: { POSITION: 0 }, indices: 1, material: 0 },
            ],
          },
        ],
        materials: [{ doubleSided: true }],
        buffers: [{ byteLength: buf.byteLength, uri }],
        bufferViews: [
          { buffer: 0, byteLength: vertices.byteLength },
          {
            buffer: 0,
            byteOffset: vertices.byteLength,
            byteLength: indices.byteLength,
          },
        ],
        accessors: [
          {
            bufferView: 0,
            componentType: 5126,
            count: v.length,
            type: 'VEC3',
            min: [0, 1, 2].map((i) =>
              Math.min(...v.map((p) => Math.fround(p[i]))),
            ),
            max: [0, 1, 2].map((i) =>
              Math.max(...v.map((p) => Math.fround(p[i]))),
            ),
          },
          {
            bufferView: 1,
            componentType: 5123,
            count: indices.length,
            type: 'SCALAR',
          },
        ],
      }),
    )
  }
  let c = document.createElement('canvas'),
    g = c.getContext('2d'),
    gif = GIFEncoder(),
    chunks = []
  c.width = 640
  c.height = 440
  let rec = ext === 'webm' && new MediaRecorder(c.captureStream(24))
  if (rec) {
    rec.ondataavailable = (e) => chunks.push(e.data)
    rec.onstop = () => out(new Blob(chunks, { type: 'video/webm' }))
    rec.start()
  }
  toast('Rendering rotation…')
  let temp = document.createElement('canvas')
  Object.defineProperties(temp, {
    clientWidth: { value: 320 },
    clientHeight: { value: 220 },
  })
  for (let i = 0; i < 60; i++) {
    surface(temp, fn, n, (i * Math.PI) / 30, curves(n, models.get(n.id)), pref)
    g.fillStyle = '#191c22'
    g.fillRect(0, 0, 640, 440)
    g.drawImage(temp, 0, 0)
    if (!rec) {
      let data = g.getImageData(0, 0, 640, 440).data,
        palette = quantize(data, 128)
      gif.writeFrame(applyPalette(data, palette), 640, 440, {
        palette,
        delay: 65,
      })
    }
    await new Promise((r) => setTimeout(r, rec ? 45 : 0))
  }
  if (rec) rec.stop()
  else {
    gif.finish()
    out(gif.bytes())
  }
}
async function init() {
  let data = offline ? { data: window.AXIOM_SNAPSHOT } : await request('/load')
  vault = data.root
  rev = data.rev

  db = data.data || { boards: demo(), folders: [] }
  apply()
  open(db.boards[0])
  if (!data.data) changed()
  tick(0)
  if (!offline && pref.autoUpdate)
    update('download').catch((e) => console.warn('Update check:', e.message))
}
init().catch((e) => {
  stage.textContent = e.message
  console.error(e)
})
