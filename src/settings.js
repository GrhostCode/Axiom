// Key, label, control, initial value, limits or choices.
const groups = [
  [
    'Appearance',
    'Palette',
    [
      ['theme', 'Theme', 'select', 'Dark', ['Dark', 'Light', 'Omarchy']],
      ['accent', 'Accent', 'color', '#74dfbf'],
      ['size', 'Text size (px)', 'number', 14, [11, 21]],
      ['width', 'Vault sidebar width', 'number', 237, [200, 400]],
      ['radius', 'Node corner radius', 'number', 14, [0, 30]],
      ['shadows', 'Node shadows', 'checkbox', true],
      ['motion', 'Interface animations', 'checkbox', true],
      ['speed', 'Animation speed', 'number', 1, [0.2, 3, 0.1]],
    ],
  ],
  [
    'Canvas',
    'LayoutDashboard',
    [
      ['dots', 'Show dot grid', 'checkbox', true],
      ['grid', 'Grid spacing', 'number', 24, [12, 64]],
      ['dotSize', 'Dot radius', 'number', 1, [0.5, 2.5, 0.25]],
      ['density', 'Minimum dot spacing', 'number', 16, [10, 30]],
      ['snap', 'Snap nodes to grid', 'checkbox', false],
      ['map', 'Show minimap', 'checkbox', true],
      ['wheel', 'Scroll zoom sensitivity', 'number', 1, [0.2, 3, 0.1]],
      ['zoomLimit', 'Maximum board zoom', 'number', 4, [2, 12]],
      ['fitMargin', 'Fit padding', 'number', 43, [20, 100]],
    ],
  ],
  [
    'Connections',
    'Cable',
    [
      ['wire', 'Wire style', 'select', 'Curve', ['Curve', 'Straight', 'Elbow']],
      ['wireSize', 'Line thickness', 'number', 2.25, [1, 6, 0.25]],
      ['pinSize', 'Port diameter', 'number', 10, [6, 18]],
      ['pinLabels', 'Show unconnected port labels', 'checkbox', true],
      ['values', 'Show input values', 'checkbox', true],
      ['pull', 'Pull to disconnect (px)', 'number', 24, [12, 100]],
      ['trace', 'Highlight links on hover', 'checkbox', true],
    ],
  ],
  [
    'Graphs',
    'ChartSpline',
    [
      ['plotGrid', '2D grid', 'checkbox', true],
      ['labels', 'Axis numbers', 'checkbox', true],
      ['shading', 'Shade under curves', 'checkbox', true],
      ['lineWidth', 'Curve thickness', 'number', 2.3, [0.5, 5, 0.1]],
      ['precision', 'Output decimal places', 'number', 4, [0, 9]],
      [
        'resolution',
        'Surface mesh density',
        'select',
        '52',
        ['24', '36', '52', '72'],
      ],
      ['floorGrid', '3D floor grid', 'checkbox', true],
      ['orbitSpeed', 'Orbit sensitivity', 'number', 1, [0.2, 3, 0.1]],
      [
        'xRange',
        'New graph horizontal range (±)',
        'number',
        6.28,
        [0.01, 10000, 0.01],
      ],
      [
        'yRange',
        'New graph vertical range (±)',
        'number',
        3,
        [0.01, 10000, 0.01],
      ],
    ],
  ],
  [
    'Simulation',
    'Orbit',
    [
      ['running', 'Run pendulums and oscillators', 'checkbox', true],
      ['simSpeed', 'Simulation speed', 'number', 1, [0.1, 4, 0.1]],
      [
        'fps',
        'Live updates per second',
        'select',
        '24',
        ['10', '15', '24', '30', '60'],
      ],
      ['amplitude', 'New pendulum amplitude (°)', 'number', 18, [1, 180]],
      [
        'gravity',
        'New pendulum gravity (m/s²)',
        'number',
        9.81,
        [0.01, 100, 0.01],
      ],
    ],
  ],
  [
    'Cursors',
    'MousePointer2',
    [
      ['pointer', 'Custom cursor', 'checkbox', true],
      ['cursor', 'Your cursor', 'color', '#82ebce'],
      ['cursorSize', 'Cursor size', 'number', 28, [14, 58]],
      ['agent', 'Agent cursor', 'color', '#ff93ce'],
      [
        'agentTime',
        'Agent visibility (seconds)',
        'number',
        3.2,
        [0.5, 30, 0.1],
      ],
    ],
  ],
  [
    'Agents & vault',
    'HardDrive',
    [
      ['control', 'Allow MCP in this window', 'checkbox', false],
      ['autosave', 'Save delay (ms)', 'number', 240, [50, 2000, 10]],
      ['historyLimit', 'Undo history length', 'number', 65, [5, 200]],
    ],
  ],
  [
    'Updates',
    'Download',
    [['autoUpdate', 'Check and download at startup', 'checkbox', true]],
  ],
]
export const defaults = Object.fromEntries(
  groups.flatMap((g) => g[2].map(([k, , , v]) => [k, v])),
)
let lastPosition
export function showSettings({
  pref,
  agent,
  offline,
  vault,
  icon,
  esc,
  onSave,
  update,
}) {
  const openWindow = document.getElementById('preferences')
  if (openWindow) {
    if (openWindow.classList.contains('rolled'))
      openWindow.querySelector('.roll').click()
    openWindow.focus({ preventScroll: true })
    return
  }
  const el = document.createElement('section')
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-label', 'Settings')
  el.tabIndex = -1
  el.id = 'preferences'
  function row([key, label, type, initial, options]) {
    const value = key === 'control' ? !!agent : pref[key]
    const input =
      type === 'select'
        ? '<select name="' +
          key +
          '">' +
          options
            .map(
              (v) =>
                '<option ' +
                (v === String(value) ? 'selected' : '') +
                '>' +
                v +
                '</option>',
            )
            .join('') +
          '</select>'
        : '<input name="' +
          key +
          '" type="' +
          type +
          '" ' +
          (type === 'checkbox'
            ? value
              ? 'checked'
              : ''
            : 'value="' + esc(value) + '"') +
          (type === 'number'
            ? ' required min="' +
              options[0] +
              '" max="' +
              options[1] +
              '" step="' +
              (options[2] || 1) +
              '"'
            : '') +
          (offline && key === 'control' ? ' disabled' : '') +
          '>'
    return '<label><span>' + label + '</span>' + input + '</label>'
  }
  el.innerHTML =
    '<div class="settingsBar"><span>' +
    icon('Settings2', 18) +
    'Settings</span><div class="grow"></div><button type="button" class="roll" title="Minimize settings"></button><button type="button" class="back" title="Close settings">' +
    icon('X') +
    '</button></div><form><nav aria-label="Settings categories">' +
    groups
      .map(
        ([title, ic], i) =>
          '<button type="button" data-page="' +
          i +
          '">' +
          icon(ic) +
          title +
          '</button>',
      )
      .join('') +
    '</nav><div class="settingsMain">' +
    groups
      .map(
        ([title, ic, fields], i) =>
          '<section hidden><h2>' +
          icon(ic, 22) +
          title +
          '</h2>' +
          fields.map(row).join('') +
          (title === 'Updates'
            ? '<div class="updatePanel"><p class="updateVersion"></p><p class="updateState" role="status"></p><button type="button" class="checkUpdate">Check now</button><button hidden type="button" class="getUpdate">Download update</button><p class="releaseNotes"></p></div>'
            : '') +
          (i === 6
            ? '<p>Use a trusted MCP client with the command <code>axiom mcp</code>. Access turns off on reload. A local model can connect through its MCP client.</p><h3>Vault location</h3><code>' +
              esc(vault || 'Standalone copy') +
              '</code>'
            : '') +
          '<button type="button" class="restore">Reset this section</button></section>',
      )
      .join('') +
    '</div><div class="settingsActions"><span role="alert"></span><button type="button" class="cancel">Cancel</button><button class="primary" type="submit">Save changes</button></div></form>'
  document.body.append(el)
  const form = el.querySelector('form'),
    panels = [...el.querySelectorAll('.settingsMain section')],
    buttons = [...el.querySelectorAll('[data-page]')]
  const check = el.querySelector('.checkUpdate'),
    get = el.querySelector('.getUpdate'),
    state = el.querySelector('.updateState')
  async function refresh(action) {
    check.disabled = get.disabled = true
    state.textContent =
      action === 'download' ? 'Downloading and verifying…' : 'Checking…'
    try {
      const data = offline ? { disabled: true } : await update(action)
      if (data.disabled) {
        state.textContent = 'Open the installed Axiom app to check for updates.'
        el.querySelector('[name=autoUpdate]').disabled = true
        return
      }
      const { current, repo, ready, latest } = data
      el.querySelector('.updateVersion').textContent =
        'Axiom ' + current + ' · ' + repo
      get.hidden = !latest?.available || latest.version === ready?.version
      state.textContent = ready
        ? 'Version ' +
          ready.version +
          ' verified. Close and reopen Axiom to install.'
        : latest?.available
          ? 'Version ' + latest.version + ' available'
          : latest
            ? 'You’re up to date.'
            : 'Checks stable GitHub releases. Updates install when you reopen Axiom.'
      el.querySelector('.releaseNotes').textContent =
        latest?.notes || ready?.notes || ''
    } catch (error) {
      state.textContent = error.message
    }
    check.disabled = get.disabled = false
  }
  check.onclick = () => refresh('check')
  get.onclick = () => refresh('download')
  function page(i) {
    if (groups[i][0] === 'Updates') refresh('status')
    panels.forEach((p, j) => {
      p.hidden = i !== j
      buttons[j].classList.toggle('chosen', i === j)
    })
    el.querySelector('.settingsMain').scrollTop = 0
  }
  buttons.forEach((btn, i) => (btn.onclick = () => page(i)))
  panels.forEach(
    (panel, i) =>
      (panel.querySelector('.restore').onclick = () => {
        for (let [key, , type, v] of groups[i][2]) {
          const field = form.elements.namedItem(key)
          if (type === 'checkbox') field.checked = v
          else field.value = v
        }
      }),
  )
  const bar = el.querySelector('.settingsBar'),
    roll = el.querySelector('.roll')
  let drag
  function move(x, y) {
    const left = Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8))
    const top = Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8))
    el.style.left = left + 'px'
    el.style.top = top + 'px'
  }
  function position() {
    move(
      lastPosition?.x ?? (innerWidth - el.offsetWidth) / 2,
      lastPosition?.y ?? (innerHeight - el.offsetHeight) / 2,
    )
  }
  function toggle() {
    const minimized = el.classList.toggle('rolled')
    form.hidden = minimized
    roll.title = minimized ? 'Restore settings' : 'Minimize settings'
    roll.setAttribute('aria-expanded', String(!minimized))
    roll.innerHTML = icon(minimized ? 'Maximize2' : 'Minus')
    if (minimized) move(el.offsetLeft, el.offsetTop)
    else position()
  }
  roll.onclick = toggle
  roll.innerHTML = icon('Minus')
  roll.setAttribute('aria-expanded', 'true')
  bar.onpointerdown = (e) => {
    if (e.button !== 0 || e.target.closest('button')) return
    drag = {
      id: e.pointerId,
      x: e.clientX - el.offsetLeft,
      y: e.clientY - el.offsetTop,
    }
    bar.setPointerCapture(e.pointerId)
    el.focus({ preventScroll: true })
    e.preventDefault()
  }
  bar.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    lastPosition = { x: e.clientX - drag.x, y: e.clientY - drag.y }
    position()
  }
  bar.onlostpointercapture = () => (drag = null)
  bar.ondblclick = (e) => {
    if (!e.target.closest('button')) toggle()
  }
  position()
  window.addEventListener('resize', position)
  const close = () => {
    window.removeEventListener('resize', position)
    el.remove()
  }
  el.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      if (form.hidden) toggle()
      form.requestSubmit()
    }
    e.stopPropagation()
  }
  el.querySelector('.back').onclick = el.querySelector('.cancel').onclick =
    close
  form.addEventListener(
    'invalid',
    (e) => page(panels.indexOf(e.target.closest('section'))),
    true,
  )
  form.onsubmit = (e) => {
    e.preventDefault()
    const data = {}
    for (let [key, val] of Object.entries(defaults)) {
      const field = form.elements.namedItem(key)
      data[key] =
        typeof val === 'boolean'
          ? field.checked
          : typeof val === 'number'
            ? Number(field.value)
            : field.value
    }
    if (data.cursor === data.agent) {
      page(5)
      el.querySelector('[role=alert]').textContent =
        'Choose different cursor colors.'
      return
    }
    const control = data.control
    delete data.control
    close()
    onSave(data, control)
  }
  page(0)
  el.focus({ preventScroll: true })
}
