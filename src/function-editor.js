import {
  analyze,
  compile,
  node,
  slotsFor,
  equations,
  seriesColor,
} from './model'
import { wave, surface } from './plots'

const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const tools = [
  ['x²', 'Square', '^{2}'],
  ['xⁿ', 'Power', '^{#?}'],
  ['√', 'Square root', '\\sqrt{#0}'],
  ['½', 'Fraction', '\\frac{#0}{#?}'],
  ['π', 'Pi', '\\pi'],
  ['sin', 'Sine', '\\sin(#0)'],
  ['cos', 'Cosine', '\\cos(#0)'],
  ['tan', 'Tangent', '\\tan(#0)'],
]
export function plotFields(n) {
  const is2 = n.kind === 'function'
  return `<section class="composer">
 <div class="eqtop"><div id="seriesList"></div><button type="button" id="addEq">＋ Add equation</button><button type="button" id="toggleSource" hidden>Plain text</button></div>
 <div class="expression"><input type="color" aria-label="Equation color" id="curveColor"><span id="lhs"></span><div id="notation"></div><textarea aria-label="Expression" rows="2" name="text" spellcheck="false">${escape(n.text)}</textarea></div>
 <div class="mathkeys" hidden>${tools.map(([label, title], i) => `<button type="button" data-tool-index="${i}" title="${title}">${label}</button>`).join('')}</div>
 <div id="suggest"></div>
 <div id="equationHint" role="status"></div>
 <canvas class="livePlot" aria-label="Graph preview"></canvas>
 <div class="variableHeader"><span>Variables</span><button type="button" id="newVariable">＋ Add variable</button></div>
 <div id="bindings"></div>
 <div id="newBinding" hidden><div class="newrow"><input aria-label="Variable name" id="newName" placeholder="Name" autocomplete="off" spellcheck="false"><span>=</span><input aria-label="Variable value" type="number" step="any" id="newValue" placeholder="Value"><button type="button" id="addBinding" title="Add to equation">✓</button><button type="button" id="dismissBinding" title="Cancel variable">×</button></div><small id="insertHint"></small></div>
 <div id="bindingError" role="alert"></div>
 <div class="outputConfig"><div class="eqtop"><span>Numeric output</span><strong id="sampleResult"></strong></div>
 <div class="sampleFields"><label>Equation<select name="outputIndex"></select></label>
 <label>At x<input name="sampleX" type="number" step="any" required value="${n.sampleX ?? 0}"></label>
 ${is2 ? '' : '<label>At y<input name="sampleY" type="number" step="any" required value="' + (n.sampleY ?? 0) + '"></label>'}</div></div>
 <details><summary>Advanced</summary>
 ${is2 ? `<label>Function name<input name="symbol" value="${escape(n.symbol || 'f')}" required pattern="[a-zA-Z]+"></label>` : ''}
 <div class="fields">
 <label>${is2 ? 'Horizontal range' : 'Grid extent'} (±)<input type="number" name="range" step="any" min=".01" max="10000" required value="${n.range || (is2 ? 6.28 : 5)}"></label>
 ${is2 ? `<label>Vertical range (±)<input type="number" name="vertical" step="any" min=".01" required value="${n.vertical || 3}"></label>` : ''}
 </div><p>These set the starting graph view. You can also zoom with Ctrl + scroll.</p>
 </details>
 </section>`
}

// MathLive serializes multi-letter identifiers with a space between each letter.
// Axiom uses an explicit multiplication sign between distinct named quantities.
function mathSource(field) {
  return field
    .getValue('ascii-math')
    .replace(/\s+/g, '')
    .replace(/[∗⋅×]/g, '*')
    .replaceAll('−', '-')
    .replaceAll('÷', '/')
    .replaceAll('≤', '<=')
    .replaceAll('≥', '>=')
    .replaceAll('≠', '!=')
    .replace(/log_\((10|2)\)/g, 'log$1')
    .replace(/_\((\w+)\)/g, '_$1')
}
function latex(n, text) {
  const info = analyze({ ...n, text })
  const opt = {
    parenthesis: 'auto',
    implicit: 'hide',
    handler: (t) => {
      if (
        t.isSymbolNode &&
        info.inputs.some((s) => s.name === t.name && !s.call) &&
        t.name.length > 1
      )
        return '\\mathrm{' + t.name.replaceAll('_', '\\_') + '}'
    },
  }
  if (info.implicit)
    return info.tree.args.map((t) => t.content.toTex(opt)).join('=')
  return (info.label ? info.label + '=' : '') + info.tree.toTex(opt)
}
let mathReady
async function mathLibrary() {
  if (!window.MathfieldElement) {
    mathReady ??= new Promise((ok, fail) => {
      const script = document.createElement('script')
      script.onload = ok
      script.onerror = fail
      script.src = '/mathlive.min.js'
      document.head.append(script)
    })
    await mathReady
  }
  await customElements.whenDefined('math-field')
  MathfieldElement.fontsDirectory = '/fonts'
  MathfieldElement.soundsDirectory = null
}
export function sliderValue(m, value) {
  m.value = value
  const extent = Math.max(5, Math.ceil(Math.abs(value) * 2))
  if (value >= m.max) m.max = extent
  if (value <= m.min) m.min = -extent
  if (
    Math.abs((value - m.min) / m.step - Math.round((value - m.min) / m.step)) >
    1e-7
  ) {
    const [mantissa, exp = '0'] = String(value).split('e')
    const places = (mantissa.split('.')[1]?.length || 0) - Number(exp)
    m.step = Math.min(m.step, 10 ** -Math.max(1, places))
  }
}
export function plotEditor({
  dlg,
  n,
  b,
  colors,
  offline,
  pref,
  time,
  oscillatorClock,
  tex,
}) {
  const $ = (s) => dlg.querySelector(s)
  const root = $('.composer'),
    text = $('textarea'),
    live = $('.livePlot'),
    bindings = $('#bindings'),
    error = $('#bindingError'),
    name = $('#newName'),
    value = $('#newValue'),
    newRow = $('#newBinding'),
    toggle = $('#toggleSource'),
    keys = $('.mathkeys'),
    notation = $('#notation')
  const is2 = n.kind === 'function'
  const entries = equations(n)
  if (!entries.length) entries.push('')
  const tints = entries.map((_, i) => seriesColor(n, i))
  let index = 0,
    selected = Math.min(n.outputIndex || 0, entries.length - 1)
  const pick = $('[name=outputIndex]'),
    color = $('#curveColor'),
    list = $('#seriesList')
  text.value = entries[0]
  const allText = () => {
    entries[index] = text.value
    return entries.join('\n')
  }
  function equationTab(s, i) {
    if (i === index || !s) return 'Eq. ' + (i + 1)
    try {
      return tex(latex(n, s))
    } catch {
      return escape(s)
    }
  }
  function tabs() {
    list.hidden = entries.length < 2
    list.innerHTML = entries
      .map(
        (s, i) =>
          '<div class="eqrow ' +
          (index === i ? 'editing' : '') +
          '" style="--pin:' +
          tints[i] +
          '"><button type="button" data-eq="' +
          i +
          '"><i></i>' +
          equationTab(s, i) +
          '</button>' +
          (entries.length > 1
            ? '<button type="button" data-remove="' +
              i +
              '" title="Remove equation">×</button>'
            : '') +
          '</div>',
      )
      .join('')
    pick.innerHTML = entries
      .map(
        (s, i) =>
          '<option value="' +
          i +
          '">' +
          (i + 1) +
          ' · ' +
          escape(s) +
          '</option>',
      )
      .join('')
    pick.value = selected
    color.value = tints[index]
    root.style.setProperty('--ink', color.value)
  }
  function choose(i) {
    index = i
    text.value = entries[i]
    tabs()
    if (visual) visualMode()
    else text.focus()
    preview()
  }
  list.onclick = (e) => {
    const el = e.target.closest('button')
    if (!el) return
    if (el.dataset.eq != null) {
      choose(+el.dataset.eq)
      return
    }
    const i = +el.dataset.remove
    entries.splice(i, 1)
    tints.splice(i, 1)
    if (selected >= i) selected = Math.max(0, selected - 1)
    if (index >= i) index = Math.max(0, index - 1)
    modified()
    choose(index)
  }
  $('#addEq').onclick = () => {
    if (!text.value.trim()) {
      text.focus()
      return
    }
    tints.push(
      colors.slice(1).find((c) => !tints.includes(c)) ||
        colors[entries.length % colors.length],
    )
    entries.push('')
    modified()
    choose(entries.length - 1)
  }
  pick.onchange = () => {
    selected = +pick.value
    modified()
    preview()
  }
  color.oninput = () => {
    tints[index] = color.value
    if (!index) $('[name=color]').value = color.value
    preview()
  }
  tabs()
  let visual = false,
    field,
    signature,
    rows = [],
    writes = new Map(),
    drafts = new Map(),
    styleColor = new Map(),
    previewRange = null
  const modified = () => (dlg.dataset.modified = 'true')
  const numeric = (slot) =>
    !slot.call &&
    (!slot.source || (slot.source.kind === 'variable' && !slot.source.formula))
  function draftColor(slot, i) {
    if (n.pinColors?.[slot.name]) return n.pinColors[slot.name]
    if (!styleColor.has(slot.name)) {
      const assigned = [
        ...Object.values(n.pinColors || {}),
        ...styleColor.values(),
      ]
      styleColor.set(
        slot.name,
        colors.find((c) => !assigned.includes(c)) || colors[i % colors.length],
      )
    }
    return styleColor.get(slot.name)
  }
  function read(s) {
    if (s.source) return writes.get(s.source.id) ?? s.source.value
    return drafts.get(s.name)
  }
  function rowsFor(slots) {
    rows = slots
    for (let name of styleColor.keys())
      if (!slots.some((s) => s.name === name) && !drafts.has(name))
        styleColor.delete(name)
    const sig = JSON.stringify(slots.map((s) => [s.name, s.source?.id, s.call]))
    if (sig !== signature) {
      signature = sig
      bindings.innerHTML =
        slots
          .map((s, i) => {
            let source = s.source
            const description = source
              ? source.title === s.name &&
                !source.formula &&
                source.kind === 'variable'
                ? 'Linked slider'
                : source.title
              : s.call
                ? 'Function'
                : 'New slider'
            return `<div class="param" style="--pin:${draftColor(s, i)}"><i></i><div class="label"><button type="button" data-symbol="${i}" title="Insert at cursor">${escape(s.name)}${s.call ? '(x)' : ''}</button><span>${escape(description)}</span></div>${numeric(s) ? `<span>=</span><input type="number" step="any" data-param="${i}" aria-label="${escape(s.name)} value" placeholder="Unlinked" ${source ? 'required' : ''}>` : `<span>${source ? 'Linked' : 'Connect on canvas'}</span>`}</div>`
          })
          .join('') ||
        '<p>Use a name like <b>height</b> in your equation to give it a slider.</p>'
    }
    bindings.querySelectorAll('[data-param]').forEach((input) => {
      if (input !== document.activeElement)
        input.value = read(slots[input.dataset.param]) ?? ''
    })
  }
  function preview() {
    const draft = {
      ...n,
      text: allText(),
      seriesColors: tints,
      outputIndex: selected,
      sampleX: +$('[name=sampleX]').value,
      sampleY: +$('[name=sampleY]')?.value || 0,
      range: +$('[name=range]').value || n.range,
      vertical: +$('[name=vertical]')?.value || n.vertical,
      color: $('[name=color]').value,
    }
    tabs()
    const slots = slotsFor(b, draft)
    rowsFor(slots)
    $('#lhs').textContent = /(?<![<>!=])=(?!=)/.test(text.value)
      ? ''
      : is2
        ? ($('[name=symbol]').value || 'f') + '(x) ='
        : 'z ='
    const nodes = b.nodes.map((x) =>
      x === n
        ? draft
        : writes.has(x.id)
          ? { ...x, value: writes.get(x.id) }
          : x,
    )
    const edges = [...b.edges]
    for (let s of slots)
      if (!s.source && !s.call && drafts.has(s.name)) {
        const m = node('variable', 0, 0, s.name, s.name, {
          value: drafts.get(s.name),
          color: styleColor.get(s.name),
        })
        nodes.push(m)
        edges.push([m.id, n.id, s.name])
      }
    const model = compile(
      { nodes, edges },
      time(),
      structuredClone(oscillatorClock),
    ).get(n.id)
    for (const [i, slot] of model.slots.entries()) {
      const label = bindings.children[i]?.lastElementChild
      const source = slot.outputId
        ? slot.out?.outputs?.get(slot.outputId)
        : slot.out
      if (label && source && !slot.call && !numeric(slot))
        label.textContent = Number.isFinite(source.val)
          ? '= ' + Number(source.val.toFixed(pref.precision))
          : '—'
    }
    const hint = $('#equationHint')
    hint.textContent = model.error || ''
    $('#sampleResult').textContent = model.implicit
      ? 'Implicit curve'
      : !model.error && Number.isFinite(model.val)
        ? (is2 ? 'y' : 'z') + ' = ' + Number(model.val.toPrecision(6))
        : '—'
    live.hidden = !!model.error
    previewRange = null
    if (model.error) return
    if (is2) {
      let v = draft.vertical || 3
      const range = draft.range || 6.28
      if (
        !model.implicit &&
        !n.center &&
        !n.magnify &&
        !n.zoomX &&
        !n.zoomY &&
        !n.offset &&
        !root.dataset.manualRange &&
        (drafts.size || writes.size)
      ) {
        const samples = Array.from({ length: 51 }, (_, i) =>
          Math.abs(model.fn(range * (i / 25 - 1))),
        )
          .filter(Number.isFinite)
          .sort((a, b) => a - b)
        let peak = samples[Math.floor(samples.length * 0.94)]
        if (peak >= v && peak < 1e8) v = previewRange = Math.ceil(peak * 1.2)
      }
      wave(
        live,
        model.fn,
        draft.color,
        range / (n.magnify || 1) / (n.zoomX || 1),
        n.offset,
        v / (n.magnify || 1) / (n.zoomY || 1),
        n.center,
        model.implicit,
        model.series,
        { ...pref, point: [draft.sampleX, model.val, model.selected] },
      )
    } else surface(live, model.fn, draft, undefined, model.series, pref)
  }
  function rawMode() {
    visual = false
    notation.hidden = keys.hidden = true
    text.hidden = false
    toggle.textContent = 'Visual math'
    text.focus()
  }
  function visualMode() {
    if (!field) return
    let source
    try {
      source = latex(n, text.value)
    } catch {
      source = text.value
    }
    field.setValue(source, { silenceNotifications: true })
    $('#suggest').replaceChildren()
    visual = true
    notation.hidden = keys.hidden = false
    text.hidden = true
    toggle.textContent = 'Plain text'
    field.focus({ preventScroll: true })
    field.position = field.lastOffset
  }
  function showNew() {
    newRow.hidden = false
    $('#newVariable').hidden = true
    name.focus()
    explain()
  }
  function hideNew() {
    name.value = value.value = ''
    newRow.hidden = true
    $('#newVariable').hidden = false
    error.textContent = ''
  }
  function explain() {
    let key = name.value.trim()
    $('#insertHint').textContent = !key
      ? 'Name the variable and give it a starting value.'
      : rows.some((s) => s.name === key)
        ? 'Set the value of ' + key + '.'
        : text.value.trim()
          ? 'Adds + ' + key + ' to your equation.'
          : 'Uses ' + key + ' as the equation.'
  }
  function insert() {
    if (newRow.hidden) return true
    const key = name.value.trim(),
      num = value.valueAsNumber
    const fail = (msg, el) => {
      error.textContent = msg
      el.focus()
      return false
    }
    let single = slotsFor(b, { ...n, text: key })
    if (single.length !== 1 || single[0].name !== key || single[0].call)
      return fail('Use a variable name such as height or wave_speed.', name)
    if (!Number.isFinite(num))
      return fail('Enter a number for ' + key + '.', value)
    const current = rows.find((s) => s.name === key)
    if (current && !numeric(current))
      return fail('Choose a name that is not already computed.', name)
    if (current?.source) writes.set(current.source.id, num)
    else drafts.set(key, num)
    if (!current) {
      let expr = text.value.trim()
      text.value =
        expr + (!expr || /[+*/^(,=\-]$/.test(expr) ? '' : ' + ') + key
      if (
        !slotsFor(b, { ...n, text: text.value }).some((s) => s.name === key)
      ) {
        text.value = expr
        drafts.delete(key)
        return fail('Complete your equation before adding a variable.', name)
      }
      if (visual) visualMode()
    }
    modified()
    hideNew()
    preview()
    return true
  }
  bindings.oninput = (e) => {
    const s = rows[e.target.dataset.param]
    if (!s) return
    const num = e.target.valueAsNumber,
      map = s.source ? writes : drafts,
      key = s.source?.id ?? s.name
    if (Number.isFinite(num)) map.set(key, num)
    else map.delete(key)
    preview()
  }
  for (let el of [name, value]) {
    el.oninput = () => {
      error.textContent = ''
      explain()
    }
    el.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        insert()
      }
    }
  }
  $('#newVariable').onclick = showNew
  $('#dismissBinding').onclick = hideNew
  $('#addBinding').onclick = insert
  text.oninput = () => {
    const prefix = text.value
      .slice(0, text.selectionStart)
      .match(/[a-z]+$/i)?.[0]
    $('#suggest').innerHTML = prefix
      ? ['sin', 'cos', 'sqrt', 'tan', 'log', 'exp', 'abs', 'atan', 'pi']
          .filter((x) => x.startsWith(prefix))
          .map(
            (x) =>
              '<button type="button" data-act="suggest:' +
              x +
              '">' +
              x +
              '</button>',
          )
          .join('')
      : ''
    preview()
    explain()
  }
  for (const el of dlg.querySelectorAll(
    '[name=range],[name=vertical],[name=symbol],[name=color],[name=sampleX],[name=sampleY]',
  ))
    el.oninput = () => {
      if (el.name === 'color') tints[0] = el.value
      if (el.name === 'vertical') root.dataset.manualRange = 'yes'
      preview()
    }
  toggle.onclick = () => (visual ? rawMode() : visualMode())
  keys.onpointerdown = (e) => e.preventDefault()
  keys.onclick = (e) =>
    insertTool(e.target.closest('button')?.dataset.toolIndex)
  function insertTool(index) {
    const item = tools[index]
    if (!item) return
    field.focus()
    field.insert(item[2])
    syncField()
  }
  bindings.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-symbol]')) e.preventDefault()
  })
  bindings.addEventListener('click', (e) => {
    const symbol = e.target.closest('[data-symbol]')
    if (!symbol) return
    const s = rows[symbol.dataset.symbol]
    if (visual) {
      field.focus()
      field.insert(s.name + (s.call ? '(#?)' : ''))
      syncField()
    } else {
      text.setRangeText(
        s.name + (s.call ? '(x)' : ''),
        text.selectionStart,
        text.selectionEnd,
        'end',
      )
      text.focus()
      text.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
  function syncField() {
    text.value = mathSource(field)
    modified()
    preview()
    explain()
  }
  preview()
  if (!offline)
    mathLibrary()
      .then(() => {
        if (!root.isConnected || !dlg.open) return
        field = document.createElement('math-field')
        field.setAttribute('aria-label', 'Equation')
        notation.append(field)
        field.mathVirtualKeyboardPolicy = 'manual'
        field.smartMode = false
        field.smartSuperscript = true
        field.inlineShortcuts = {
          '*': '\\cdot',
          sin: '\\sin',
          cos: '\\cos',
          tan: '\\tan',
          sqrt: '\\sqrt{#?}',
          pi: '\\pi',
          log: '\\log',
          exp: '\\exp',
        }
        field.addEventListener('input', syncField)
        field.addEventListener('keydown', (e) => {
          if (e.altKey && /^[1-8]$/.test(e.key)) {
            e.preventDefault()
            insertTool(+e.key - 1)
          }
        })
        for (const button of keys.children)
          button.title += ' · Alt ' + (+button.dataset.toolIndex + 1)

        field.addEventListener('paste', (e) => {
          const raw = e.clipboardData.getData('text/plain')
          if (!raw || raw.includes('\\')) return
          e.preventDefault()
          try {
            field.insert(latex(n, raw), { format: 'latex' })
          } catch {
            field.insert(raw, { format: 'ascii-math' })
          }
          syncField()
        })
        toggle.hidden = false
        if (!dlg.dataset.modified && !text.value.includes('?')) visualMode()
        else rawMode()
      })
      .catch((err) => {
        console.warn('Math display unavailable', String(err), err?.stack)
        if (root.isConnected) rawMode()
      })
  return {
    sync(id) {
      writes.delete(id)
      preview()
    },
    commit(p) {
      if (!newRow.hidden && (name.value.trim() || value.value) && !insert())
        return false
      allText()
      if (entries.some((s) => !s.trim())) {
        error.textContent = 'Complete or remove empty equations.'
        return false
      }
      p.text = entries.join('\n')
      p.pinColors = { ...n.pinColors, ...Object.fromEntries(styleColor) }
      p.seriesColors = tints
      p.outputIndex = selected
      p.sampleX = Number(p.sampleX)
      if (!is2) p.sampleY = Number(p.sampleY)
      if (previewRange) p.vertical = previewRange
      const create = []
      for (let s of rows) {
        if (!numeric(s)) continue
        if (!s.source && drafts.has(s.name)) create.push(s.name)
      }
      return {
        create,
        apply() {
          for (let s of rows)
            if (s.source && writes.has(s.source.id))
              sliderValue(s.source, writes.get(s.source.id))
        },
        drafts,
        styleColor,
      }
    },
  }
}
