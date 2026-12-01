// Estensione sottile: tutta la logica sta nel motore (engine/dist/cli.js), qui solo status bar e pannello.
import { execFileSync, spawn } from 'node:child_process'
import { join } from 'node:path'
import * as vscode from 'vscode'
import { Laterale, type Dati } from './laterale.ts'

const cfg = () => vscode.workspace.getConfiguration('avanzo')
const port = () => cfg().get<number>('port', 8766)
const base = () => `http://127.0.0.1:${port()}`

/** Node 22.13+ serve per node:sqlite. */
const nodeOk = (v: string) => { const [a = 0, b = 0] = v.replace(/^v/, '').split('.').map(Number); return a > 22 || (a === 22 && b >= 13) }

/** Quale Node usare: quello configurato, poi quello dell'editor (se abbastanza recente), poi `node` nel PATH. */
function runtime(): { cmd: string; env: NodeJS.ProcessEnv } | null {
  const scelto = cfg().get<string>('nodePath', '')
  if (scelto) return { cmd: scelto, env: {} }
  if (nodeOk(process.versions.node)) return { cmd: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } }
  try {
    if (nodeOk(execFileSync('node', ['-v'], { encoding: 'utf8', timeout: 5000 }).trim())) return { cmd: 'node', env: {} }
  } catch { /* nessun node nel PATH */ }
  return null
}

let avvisato = false
/** Avvia il server staccato (resta su tra le finestre; se la porta è occupata, ne gira già uno e il nuovo esce da solo). */
function avviaServer(ctx: vscode.ExtensionContext): boolean {
  const rt = runtime()
  if (!rt) {
    if (!avvisato) void vscode.window.showWarningMessage('Avanzo: serve Node 22.13 o superiore. Installalo o imposta avanzo.nodePath.')
    avvisato = true
    return false
  }
  const cli = join(ctx.extensionPath, 'engine', 'dist', 'cli.js')
  spawn(rt.cmd, [cli, 'serve', '--no-browser', '--detach', '--port', String(port())], {
    env: { ...process.env, ...rt.env }, stdio: 'ignore', windowsHide: true, detached: true,
  }).on('error', () => {}).unref()
  return true
}

type Api = Dati

async function leggi(): Promise<Api> {
  const r = await fetch(base() + '/api', { signal: AbortSignal.timeout(5000) })
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as Api
}

function mostra(item: vscode.StatusBarItem, d: Api): void {
  const s = d.sessione?.pct, k = d.settimana?.pct
  const parti = [s !== undefined && `5h ${Math.round(s)}%`, k !== undefined && `7g ${Math.round(k)}%`].filter(Boolean)
  item.text = `$(pulse) ${parti.length ? parti.join(' · ') : 'Avanzo'}`
  const peggio = Math.max(s ?? 0, k ?? 0)
  item.backgroundColor = peggio >= 90 ? new vscode.ThemeColor('statusBarItem.errorBackground')
    : peggio >= 70 ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined
  const md = new vscode.MarkdownString()
  md.appendMarkdown('**Avanzo**\n\n')
  if (d.sessione) md.appendMarkdown(`5h: ${Math.round(d.sessione.pct)}% — resets ${new Date(d.sessione.reset).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}\n\n`)
  if (d.settimana) {
    md.appendMarkdown(`Week: ${Math.round(d.settimana.pct)}% — projected ${Math.round(d.settimana.previsto_al_reset)}% at reset\n\n`)
    if (d.settimana.esaurito_il) md.appendMarkdown(`⚠ runs out ${new Date(d.settimana.esaurito_il).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}\n\n`)
  }
  if (!d.sessione && !d.settimana) md.appendMarkdown('No limit data yet. Use Claude Code with the avanzo plugin.\n\n')
  md.appendMarkdown('_Click to open the dashboard_')
  item.tooltip = md
}

/**
 * La dashboard è la pagina del server in un iframe. La CSP vieta ogni script nel documento esterno;
 * enableScripts serve solo perché l'iframe, che eredita la sandbox, esegua la dashboard.
 */
const pagina = (page = '') => {
  const p = port()
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src http://127.0.0.1:${p} http://localhost:${p}; style-src 'unsafe-inline';">
<style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100vh}</style></head>
<body><iframe src="http://127.0.0.1:${p}/${page}"></iframe></body></html>`
}
const opzioni = () => ({ enableScripts: true, portMapping: [{ webviewPort: port(), extensionHostPort: port() }] })

let panel: vscode.WebviewPanel | undefined

function apriPannello(ctx: vscode.ExtensionContext, page = ''): void {
  if (panel) { panel.webview.html = pagina(page); return panel.reveal() }
  panel = vscode.window.createWebviewPanel('avanzo', 'Avanzo', vscode.ViewColumn.Active, opzioni())
  panel.iconPath = vscode.Uri.joinPath(ctx.extensionUri, 'media', 'avanzo.svg') // icona nella scheda
  panel.onDidDispose(() => { panel = undefined })
  panel.webview.html = pagina(page)
}

export function activate(ctx: vscode.ExtensionContext): void {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100)
  item.command = 'avanzo.open'
  item.text = '$(pulse) Avanzo'
  item.show()
  let provato = false
  const lat = new Laterale(m => { if (m.t === 'open') void apri(m.page); else void aggiorna() })
  const apri = async (page = '') => {
    try { await leggi() } catch { if (avviaServer(ctx)) await new Promise(r => setTimeout(r, 2000)) }
    apriPannello(ctx, page)
  }

  const aggiorna = async () => {
    try {
      const d = await leggi()
      mostra(item, d)
      lat.mostra(d)
    } catch {
      item.text = '$(pulse) Avanzo offline'
      item.backgroundColor = undefined
      lat.mostra(null)
      item.tooltip = 'Avanzo server not reachable. Click to start it and open the dashboard.'
      if (!provato) { provato = true; if (avviaServer(ctx)) setTimeout(() => void aggiorna(), 2500) }
    }
  }

  ctx.subscriptions.push(
    item,
    vscode.commands.registerCommand('avanzo.open', () => apri()),
    vscode.commands.registerCommand('avanzo.refresh', () => aggiorna()),
    vscode.window.registerWebviewViewProvider('avanzo.view', lat),
  )
  const timer = setInterval(() => { if (vscode.window.state.focused) void aggiorna() }, Math.max(10, cfg().get<number>('refreshSeconds', 30)) * 1000)
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) }, vscode.window.onDidChangeWindowState(s => { if (s.focused) void aggiorna() }))
  void aggiorna()
}

export function deactivate(): void {}
