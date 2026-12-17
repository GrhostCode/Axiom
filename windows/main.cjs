const { app, BrowserWindow, dialog, Menu } = require('electron')
const path = require('node:path')
app.setName('Axiom')
app.setAppUserModelId('Axiom.Desktop')
let win
async function start() {
  await app.whenReady()
  Menu.setApplicationMenu(null)
  process.env.AXIOM_VAULT ||= path.join(app.getPath('documents'), 'Axiom')
  const { address } = await import('../server.mjs')
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 720,
    minHeight: 500,
    title: 'Axiom',
    backgroundColor: '#101317',
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  })
  const web = win.webContents
  web.setWindowOpenHandler(() => ({ action: 'deny' }))
  web.on('will-navigate', (event, url) => {
    if (url !== address + '/') event.preventDefault()
  })
  web.session.setPermissionRequestHandler((_wc, _perm, respond) =>
    respond(false),
  )
  web.on('will-prevent-unload', (event) => {
    if (
      dialog.showMessageBoxSync(win, {
        type: 'warning',
        buttons: ['Keep editing', 'Discard changes'],
        defaultId: 0,
        cancelId: 0,
        message: 'You have unsaved changes. Close Axiom anyway?',
      }) === 1
    )
      event.preventDefault()
  })
  win.once('ready-to-show', () => win.show())
  await win.loadURL(address + '/')
}
if (!app.hasSingleInstanceLock() && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
  })
  app.on('window-all-closed', () => app.quit())
  start().catch((err) => {
    dialog.showErrorBox('Could not start Axiom', err.message)
    app.exit(1)
  })
}
