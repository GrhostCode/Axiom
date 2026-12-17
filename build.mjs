import { build } from 'esbuild'
import fs from 'node:fs'
fs.mkdirSync('dist', { recursive: true })
await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  outfile: 'dist/app.js',
  minify: true,
  loader: { '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' },
  legalComments: 'external',
})
for (let [from, to] of [
  ['desktop/share/axiom.svg', 'axiom.svg'],
  ['src/index.html', 'index.html'],
  ['node_modules/mathlive/mathlive.min.js', 'mathlive.min.js'],
  ['node_modules/mathlive/fonts', 'fonts'],
])
  fs.cpSync(from, 'dist/' + to, { recursive: true })
for (const module of [
  'mathlive',
  'katex',
  'lucide',
  'mathjs',
  'marked',
  'dompurify',
  '@fontsource-variable/inter',
  'jspdf',
  'gifenc',
  'html-to-image',
]) {
  const file = fs
    .readdirSync('node_modules/' + module)
    .find((name) => /^licen[sc]e/i.test(name))
  if (file)
    fs.copyFileSync(
      'node_modules/' + module + '/' + file,
      'dist/' + module.split('/').pop() + '-LICENSE.txt',
    )
}
