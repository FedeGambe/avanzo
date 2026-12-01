// Avanzo — server locale (solo Node, nessuna dipendenza). stessa API della versione 0.2:
//   POST /event   limiti d'uso dal mod tempo (hooks/register.ts)
//   GET  /api     configurazione + piano + previsione in JSON
//   GET  /api/analisi?vista=token|sessioni|tool|ottimizza&da=&a=&progetto=&sessione=
//   POST /config  salva giorni e fasce orarie
//   GET  /, /impostazioni, /analisi e gli asset della pagina
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import * as analisi from './analisi.ts'
import * as archivio from './archivio.ts'
import * as plan from './plan.ts'
import * as prezzi from './prezzi.ts'
import * as tokens from './tokens.ts'
import { DATA, isoLocal, loadJson, writeAtomic } from './util.ts'

const ROOT = join(import.meta.dirname, '..')
const CONFIG = join(DATA, 'config.json')
const LAST = join(DATA, 'limits.json')
const STORICO = join(DATA, 'storico.jsonl') // una riga per misura: {t, kind, pct, resetsAt}
const TOKEN_GIORNI = join(DATA, 'token_giorni.json') // {data: totali del giorno}, conservato oltre la vita delle trascrizioni
const DEFAULT: plan.Cfg = { giorni: [0, 1, 2, 3, 4], fasce: [['08:30', '13:00'], ['14:30', '17:30']], ping_da: '05:00' }

type Limite = { kind: string; percentUsed?: number; resetsAt: string }

function loadStorico(): plan.Campione[] {
  // ponytail: rilegge tutto il file a ogni richiesta; poche centinaia di righe al giorno,
  // se diventa lento tenere solo le ultime settimane.
  try {
    return readFileSync(STORICO, 'utf8').split('\n').filter(l => l.trim()).map(l => JSON.parse(l))
  } catch {
    return []
  }
}

/** Accoda le misure allo storico, solo se cambiate rispetto all'ultima. */
function record(limits: Limite[], now: string): void {
  const prev = new Map(loadStorico().map(s => [s.kind, `${s.pct}|${s.resetsAt}`]))
  const rows = limits
    .map(l => ({ t: now, kind: l.kind, pct: Number(l.percentUsed ?? 0), resetsAt: l.resetsAt }))
    .filter(r => prev.get(r.kind) !== `${r.pct}|${r.resetsAt}`)
  if (rows.length) {
    mkdirSync(DATA, { recursive: true })
    appendFileSync(STORICO, rows.map(r => JSON.stringify(r) + '\n').join(''), 'utf8')
  }
}

/** La config arriva dalla pagina: controlla prima di salvarla. */
export function valid(cfg: any): plan.Cfg {
  const giorni = [...new Set<number>((cfg.giorni as unknown[]).map(Number))].filter(g => Number.isInteger(g) && g >= 0 && g <= 6).sort((a, b) => a - b)
  const out: plan.Cfg = { giorni, fasce: (cfg.fasce as [string, string][]).map(([a, b]) => [a, b]), ping_da: cfg.ping_da ?? '05:00' }
  const fasce = plan.fasceMin(out) // solleva se un orario non è HH:MM
  plan.hm(out.ping_da) // idem: un ping_da vuoto romperebbe /api a ogni caricamento
  const sovrapposte = fasce.some((f, i) => i < fasce.length - 1 && f[1] > fasce[i + 1]![0])
  if (!giorni.length || !fasce.length || sovrapposte || fasce.some(([a, b]) => a >= b)) throw new Error('config non valida')
  return out
}

export function api() {
  const cfg = loadJson(CONFIG, DEFAULT)
  const limits = loadJson<{ rate_limits: Limite[]; ricevuto: string | null }>(LAST, { rate_limits: [], ricevuto: null })
  const now = new Date()
  const storico = loadStorico()
  const da = isoLocal(new Date(+now - 8 * 86400_000))
  const es = tokens.entries()
  const oggi = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000
  const out: Record<string, any> = {
    config: cfg, piano: plan.bestPing(cfg), ricevuto: limits.ricevuto,
    storico: storico.filter(s => s.t >= da), // ponytail: confronto tra ISO, stesso fuso
    giornaliero: plan.dailyUsage(storico).slice(-14), finestre_oggi: plan.windowsToday(storico, now),
    token: { oggi: tokens.total(es, oggi), giornaliero: tokens.keep(TOKEN_GIORNI, tokens.daily(es)) },
  }
  for (const lim of limits.rate_limits) {
    const at = new Date(lim.resetsAt)
    const pct = Number(lim.percentUsed ?? 0)
    if (at <= now) continue // finestra già ripartita, dato vecchio
    if (lim.kind === 'seven_day') {
      out['settimana'] = { ...plan.forecast(cfg, pct, at, now), ritmo_oggi: plan.rateToday(cfg, storico, pct, at, now), consumo: plan.burnSeries(storico, at, now) }
      out['token'].settimana = tokens.total(es, (+at - 7 * 86400_000) / 1000)
    } else if (lim.kind === 'five_hour') {
      out['sessione'] = plan.forecast5h(cfg, pct, at, now)
      out['token'].sessione = tokens.total(es, (+at - 5 * 3600_000) / 1000)
    }
  }
  return out
}

/** [da, a) in secondi dai parametri YYYY-MM-DD (giorno di `a` incluso, ora locale); senza `da` è tutto lo storico. */
function periodo(q: URLSearchParams): [number, number] {
  const giorno = (k: string) => {
    const v = q.get(k)
    if (!v) return null
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
    if (!m) throw new Error(`data non valida: ${v}`)
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  }
  const da = giorno('da'), a = giorno('a')
  return [da ? +da / 1000 : 0, a ? +new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1) / 1000 : Date.now() / 1000 + 1]
}

/** Le pagine di analisi chiedono una vista alla volta, sullo stesso periodo. */
export async function apiAnalisi(q: URLSearchParams) {
  const vista = q.get('vista') ?? ''
  if (!['token', 'sessioni', 'tool', 'ottimizza'].includes(vista)) throw new Error('vista sconosciuta')
  const [da, a] = periodo(q)
  await prezzi.caricaPrezzi()
  archivio.aggiorna()
  const cx = archivio.connect()
  try {
    const elenco = archivio.rows(cx, 'SELECT DISTINCT progetto FROM chiamate WHERE progetto IS NOT NULL ORDER BY 1').map(r => r[0])
    const prog = q.get('progetto')
    if (prog) { // viste temporanee con lo stesso nome ombreggiano le tabelle: ogni query di analisi filtra da sola
      const lit = "'" + prog.replaceAll("'", "''") + "'"
      const dei = `sessione IN (SELECT sessione FROM main.chiamate WHERE progetto = ${lit})`
      cx.exec(`CREATE TEMP VIEW chiamate AS SELECT * FROM main.chiamate WHERE progetto = ${lit}`)
      cx.exec(`CREATE TEMP VIEW tool AS SELECT * FROM main.tool WHERE ${dei}`)
      cx.exec(`CREATE TEMP VIEW turni AS SELECT * FROM main.turni WHERE ${dei}`)
    }
    const out = vistaDi(cx, vista, da, a, q)
    return q.get('sessione') ? out : { ...out, elenco_progetti: elenco }
  } finally {
    cx.close()
  }
}

function vistaDi(cx: archivio.Cx, vista: string, da: number, a: number, q: URLSearchParams): object {
  const ses = q.get('sessione')
  if (ses) return analisi.sessione(cx, ses)
  if (vista === 'token') {
    const prima: [number, number] | null = da ? [Math.max(0, da - (a - da)), da] : null // il periodo di pari durata subito prima
    return { da, a, riepilogo: analisi.riepilogo(cx, da, a), precedente: prima ? analisi.riepilogo(cx, ...prima) : null,
      giorni: analisi.perGiorno(cx, da, a), modelli: analisi.perModello(cx, da, a), progetti: analisi.perProgetto(cx, da, a),
      branch: analisi.perBranch(cx, da, a), skill: analisi.perSkill(cx, da, a), mcp: analisi.perMcp(cx, da, a) }
  }
  if (vista === 'sessioni') return { sessioni: analisi.sessioni(cx, da, a) }
  if (vista === 'tool') return { tool: analisi.tool(cx, da, a), attivita: analisi.attivita(cx, da, a) }
  return { voci: analisi.ottimizza(cx, da, a) }
}

const HTML = 'text/html; charset=utf-8', JS = 'text/javascript; charset=utf-8'
const FILES: Record<string, [string, string]> = { // elenco chiuso: niente percorsi arbitrari dal browser
  '/': ['src/index.html', HTML], '/impostazioni': ['src/impostazioni.html', HTML], '/analisi': ['src/analisi.html', HTML],
  '/app.js': ['src/app.js', JS], '/grafici.js': ['src/grafici.js', JS], '/shell.js': ['src/shell.js', JS],
  '/i18n.js': ['src/i18n.js', JS], '/analisi.js': ['src/analisi.js', JS], '/style.css': ['src/style.css', 'text/css; charset=utf-8'],
  '/baloo2.ttf': ['brand/font/Baloo2-Bold.ttf', 'font/ttf'],
  '/segno.svg': ['brand/logo/mono/avanzo-marchio-mono-neve.svg', 'image/svg+xml'],
  '/favicon.svg': ['brand/icone/avanzo-favicon.svg', 'image/svg+xml'],
  '/logo-orizzontale.svg': ['brand/logo/orizzontale/avanzo-orizzontale-piccolo-su-chiaro.svg', 'image/svg+xml'],
  '/logo-orizzontale-negativo.svg': ['brand/logo/orizzontale/avanzo-orizzontale-piccolo-su-scuro.svg', 'image/svg+xml'],
}

function send(res: ServerResponse, code: number, body: string | Buffer = '', ctype = 'application/json'): void {
  res.writeHead(code, { 'Content-Type': ctype, 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) })
  res.end(body)
}

const hostOf = (v: string) => {
  try {
    return new URL(v.includes('//') ? v : '//' + v, 'http://x').hostname
  } catch {
    return ''
  }
}

/** Solo richieste dirette alla macchina: blocca DNS rebinding (Host) e pagine web altrui (Origin). */
function locale(req: IncomingMessage, res: ServerResponse): boolean {
  const ok = (h: string) => h === '127.0.0.1' || h === 'localhost'
  const o = req.headers.origin
  if (ok(hostOf(req.headers.host ?? '')) && (!o || ok(hostOf(o)))) return true
  send(res, 403, '{"errore": "forbidden"}')
  return false
}

async function body(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = []
  let n = 0
  for await (const c of req) {
    if ((n += c.length) > 1_000_000) throw new Error('richiesta troppo grande')
    chunks.push(c)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!locale(req, res)) return
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  if (req.method === 'GET') {
    const f = FILES[url.pathname]
    if (f) return send(res, 200, readFileSync(join(ROOT, f[0])), f[1])
    if (url.pathname === '/api') return send(res, 200, JSON.stringify(api()))
    if (url.pathname === '/api/analisi') {
      try {
        return send(res, 200, JSON.stringify(await apiAnalisi(url.searchParams)))
      } catch (e) { // vista o data non valide
        return send(res, 400, JSON.stringify({ errore: String((e as Error).message) }))
      }
    }
    return send(res, 404)
  }
  if (req.method === 'POST') {
    try {
      const ev = await body(req)
      // ponytail: anche "/" — un monitor_url senza /event faceva perdere i dati in silenzio
      if ((url.pathname === '/event' || url.pathname === '/') && ev.hook_event_name === 'RateLimits') {
        const now = isoLocal(new Date())
        writeAtomic(LAST, JSON.stringify({ rate_limits: ev.rate_limits, ricevuto: now }, null, 2))
        record(ev.rate_limits, now)
      } else if (url.pathname === '/config') {
        writeAtomic(CONFIG, JSON.stringify(valid(ev), null, 2))
      } else {
        return send(res, 404)
      }
      return send(res, 204)
    } catch (e) {
      return send(res, 400, JSON.stringify({ errore: String((e as Error).message) }))
    }
  }
  send(res, 404)
}

/** Avvia il server. Se la porta è già occupata, un'istanza gira già: ritorna false. */
export function avvia(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const srv = createServer((req, res) => {
      handle(req, res).catch(e => send(res, 500, JSON.stringify({ errore: String(e?.message ?? e) })))
    })
    srv.once('error', (e: NodeJS.ErrnoException) => (e.code === 'EADDRINUSE' ? resolve(false) : (() => { throw e })()))
    srv.listen(port, '127.0.0.1', () => resolve(true))
  })
}
