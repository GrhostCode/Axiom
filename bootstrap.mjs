import { activate, activePath } from './updates.mjs'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
export function entry(name) {
  let root
  try {
    root = ['mcp', 'check'].includes(process.argv[2])
      ? activePath()
      : activate()
  } catch (e) {
    console.warn('Axiom update failed:', e.message)
    try {
      root = activePath()
    } catch {}
  }
  process.env.AXIOM_DESKTOP_UPDATES = '1'
  return root
    ? pathToFileURL(path.join(root, name))
    : new URL(name, import.meta.url)
}
if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE === '1')
  await import(entry('server.mjs'))
