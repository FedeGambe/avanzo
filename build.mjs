// Un solo file eseguibile da Node 22.13+: dist/cli.js (dist è nel repo: il plugin Claude Code si installa da git, senza build).
import { build } from 'esbuild'
import { chmodSync } from 'node:fs'

await build({
  entryPoints: ['engine/cli.ts'], outfile: 'dist/cli.js', bundle: true, platform: 'node', format: 'esm', target: 'node22',
  legalComments: 'none',
})
chmodSync('dist/cli.js', 0o755)
console.log('dist/cli.js')
