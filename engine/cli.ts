#!/usr/bin/env node
// avanzo            terminale (limiti, ritmo, token)      avanzo --once | --costs
// avanzo serve      server locale + dashboard web         --port N, --no-browser, --detach
import { spawn } from 'node:child_process'
import { parseArgs } from 'node:util'

// node:sqlite è ancora "sperimentale" per Node: l'avviso sporcherebbe il terminale.
const emit = process.emitWarning
process.emitWarning = ((w: unknown, ...a: unknown[]) => (String(w).includes('SQLite') ? undefined : (emit as Function).call(process, w, ...a))) as typeof process.emitWarning

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { port: { type: 'string', default: '8766' }, 'no-browser': { type: 'boolean' }, detach: { type: 'boolean' },
    once: { type: 'boolean' }, costs: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
})
const cmd = positionals[0] ?? 'tui'

if (values.help || !['tui', 'serve'].includes(cmd)) {
  console.log('avanzo [--once] [--costs]            terminale\navanzo serve [--port N] [--no-browser] [--detach]   dashboard web su 127.0.0.1')
  process.exit(values.help ? 0 : 1)
}

if (cmd === 'tui') {
  await (await import('./tui.ts')).tui({ once: values.once, costs: values.costs })
  process.exit(0)
}

const port = Number(values.port)
const url = `http://127.0.0.1:${port}/`

if (values.detach) { // si stacca dal processo che lo lancia (hook, estensione) e resta su: niente finestre, niente shell
  const args = [...process.execArgv, process.argv[1]!, ...process.argv.slice(2).filter(a => a !== '--detach')]
  spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  process.exit(0)
}

function apri(): void {
  if (values['no-browser']) return
  const [c, ...args] = process.platform === 'win32' ? ['cmd', '/c', 'start', '""', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url]
  spawn(c!, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}

const nuovo = await (await import('./server.ts')).avvia(port)
if (nuovo) console.log('Avanzo su', url)
apri()
if (!nuovo) process.exit(0) // già in esecuzione: apre quello e basta
