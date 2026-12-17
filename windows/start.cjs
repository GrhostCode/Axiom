const { app, dialog } = require('electron')
if (!app.requestSingleInstanceLock()) app.quit()
else
  import('../bootstrap.mjs')
    .then(({ entry }) => import(entry('windows/main.cjs')))
    .catch((error) => {
      dialog.showErrorBox('Could not load Axiom', error.message)
      app.exit(1)
    })
