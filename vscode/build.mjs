// Estensione + motore nello stesso pacchetto: engine/ ha lo stesso layout del repo (dist/cli.js, src/*, brand/*).
import { build } from 'esbuild'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

process.chdir(import.meta.dirname)
const root = join(import.meta.dirname, '..')
if (!existsSync(join(root, 'dist/cli.js'))) throw new Error('prima: npm run build nella cartella principale')

await build({ absWorkingDir: import.meta.dirname, entryPoints: ['src/extension.ts'], outfile: 'dist/extension.js', bundle: true, platform: 'node', format: 'cjs', target: 'node18', external: ['vscode'], legalComments: 'none' })

rmSync('engine', { recursive: true, force: true })
const copia = rel => { mkdirSync(join('engine', rel, '..'), { recursive: true }); cpSync(join(root, rel), join('engine', rel)) }
copia('dist/cli.js')
for (const f of readdirSync(join(root, 'src'))) if (/\.(html|js|css)$/.test(f)) copia('src/' + f)
for (const f of JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).files) if (f.startsWith('brand/')) copia(f)
writeFileSync('engine/package.json', '{"type":"module"}') // dist/cli.js è ESM: senza questo Node lo ricarica con un avviso
console.log('vscode/dist/extension.js + vscode/engine')
