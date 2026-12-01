// Terminale: `avanzo` mostra limiti, ritmo e costi senza server né browser. Solo escape ANSI, zero dipendenze.
// ponytail: niente Ink/React (centinaia di KB per due schermate); se servono layout complessi, passare a Ink.
import * as analisi from './analisi.ts'
import * as archivio from './archivio.ts'
import * as prezzi from './prezzi.ts'
import { api } from './server.ts'

export type Lang = 'it' | 'en'
type Dati = Record<string, any>
type Costi = { riepilogo: any; modelli: any[]; progetti: any[] }

const T = {
  it: { sess: 'Sessione 5h', week: 'Settimana', usedAt: 'usato', resetIn: 'si azzera tra', atReset: 'al reset', runsOut: 'finisci il',
    inBudget: 'nel budget', pace: 'ritmo', budget: 'budget', perH: '% per ora di lavoro', today: 'oggi', endToday: 'a fine oggi al massimo',
    plan: 'Piano', ping: 'primo messaggio alle', windows: 'finestre', token: 'Token', session: 'sessione', weekT: 'settimana', days: 'Ultimi giorni',
    nodata: 'Nessun dato sui limiti. Usa Claude Code col plugin avanzo: i limiti arrivano dopo ogni turno.',
    keys: '1 limiti   2 costi   r aggiorna   q esci', costs: 'Costi stimati, ultimi 30 giorni', models: 'Modelli', projects: 'Progetti',
    calls: 'chiamate', sessions: 'sessioni', noPrice: 'senza prezzo', loading: 'Carico…', d: 'g', received: 'ricevuto' },
  en: { sess: '5h session', week: 'Week', usedAt: 'used', resetIn: 'resets in', atReset: 'at reset', runsOut: 'runs out on',
    inBudget: 'within budget', pace: 'pace', budget: 'budget', perH: '% per working hour', today: 'today', endToday: 'by end of today at most',
    plan: 'Plan', ping: 'first message at', windows: 'windows', token: 'Tokens', session: 'session', weekT: 'week', days: 'Recent days',
    nodata: 'No limit data yet. Use Claude Code with the avanzo plugin: limits arrive after every turn.',
    keys: '1 limits   2 costs   r refresh   q quit', costs: 'Estimated cost, last 30 days', models: 'Models', projects: 'Projects',
    calls: 'calls', sessions: 'sessions', noPrice: 'unpriced', loading: 'Loading…', d: 'd', received: 'received' },
}

const C = (n: number) => (s: string) => `\x1b[${n}m${s}\x1b[0m`
const dim = C(2), bold = C(1), red = C(31), green = C(32), yellow = C(33), cyan = C(36)
export const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '')
const tone = (p: number) => (p >= 90 ? red : p >= 70 ? yellow : green)

export function bar(pct: number, w: number): string {
  const n = Math.round((Math.min(100, Math.max(0, pct)) / 100) * w)
  return tone(pct)('█'.repeat(n)) + dim('░'.repeat(w - n))
}

const fmtN = (n: number) => (n >= 1e9 ? (n / 1e9).toFixed(1) + 'G' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n)))
const usd = (n: number) => '$' + n.toFixed(n >= 100 ? 0 : 2)

function dur(ms: number, l: Lang): string {
  const m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60)
  return d ? `${d}${T[l].d} ${h}h` : h ? `${h}h ${m % 60}m` : `${m}m`
}

const when = (iso: string, l: Lang) => new Date(iso).toLocaleString(l, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
const pad = (s: string, w: number) => s + ' '.repeat(Math.max(0, w - strip(s).length))

/** Vista "limiti": sessione 5h, settimana, piano, token. Funzione pura: testabile senza terminale. */
export function renderLimiti(d: Dati, o: { width: number; lang: Lang; now: Date }): string[] {
  const t = T[o.lang], w = Math.max(10, Math.min(40, o.width - 34))
  const out: string[] = []
  if (!d['sessione'] && !d['settimana']) out.push(yellow(t.nodata), '')
  const s = d['sessione']
  if (s) {
    out.push(bold(t.sess))
    out.push(`  ${bar(s.pct, w)} ${bold(Math.round(s.pct) + '%')} ${t.usedAt}   ${dim(t.resetIn + ' ' + dur(+new Date(s.reset) - +o.now, o.lang))}`)
    out.push('  ' + (s.esaurito_il ? red(`${t.runsOut} ${when(s.esaurito_il, o.lang)}`) : green(`${t.atReset}: ~${Math.round(s.al_reset)}% — ${t.inBudget}`)), '')
  }
  const k = d['settimana']
  if (k) {
    out.push(bold(t.week))
    out.push(`  ${bar(k.pct, w)} ${bold(Math.round(k.pct) + '%')} ${t.usedAt}   ${dim(t.resetIn + ' ' + dur(+new Date(k.reset) - +o.now, o.lang))}`)
    out.push(`  ${t.pace} ${cyan(k.ritmo_ora)} / ${t.budget} ${cyan(k.budget_ora)} ${t.perH}` +
      (k.ritmo_oggi == null ? '' : dim(`   (${t.today}: ${k.ritmo_oggi})`)))
    out.push('  ' + (k.esaurito_il ? red(`${t.runsOut} ${when(k.esaurito_il, o.lang)}`) : green(`${t.atReset}: ~${Math.round(k.previsto_al_reset)}% — ${t.inBudget}`)))
    out.push(dim(`  ${t.endToday}: ${Math.round(k.a_fine_oggi_max)}%`), '')
  }
  const p = d['piano']
  if (p) out.push(bold(t.plan), `  ${t.ping} ${cyan(p.ping)}   ${t.windows}: ${p.finestre.map((f: any) => `${f.inizio}–${f.fine}`).join('  ')}`, '')
  const tk = d['token']
  if (tk) {
    out.push(bold(t.token), '  ' + [[t.today, tk.oggi], [t.session, tk.sessione], [t.weekT, tk.settimana]]
      .filter(([, v]) => v).map(([n, v]: any) => `${n} ${cyan(fmtN(v.totale))}`).join('   '))
    const giorni = (tk.giornaliero as any[]).slice(-7), max = Math.max(1, ...giorni.map(g => g.totale))
    out.push('', bold(t.days))
    for (const g of giorni) out.push(`  ${dim(g.data.slice(5))} ${cyan('█'.repeat(Math.round((g.totale / max) * w)))} ${fmtN(g.totale)}`)
  }
  return out
}

/** Vista "costi": ultimi 30 giorni a prezzi API (stima). */
export function renderCosti(c: Costi | null, o: { width: number; lang: Lang }): string[] {
  const t = T[o.lang]
  if (!c) return [dim(t.loading)]
  const r = c.riepilogo
  const out = [bold(t.costs), `  ${bold(usd(r.costo))}   ${r.chiamate} ${t.calls}   ${r.sessioni} ${t.sessions}` + (r.senza_prezzo ? dim(`   (${r.senza_prezzo} ${t.noPrice})`) : ''), '']
  for (const [titolo, righe] of [[t.models, c.modelli], [t.projects, c.progetti]] as [string, any[]][]) {
    out.push(bold(titolo))
    for (const x of righe) out.push(`  ${pad(String(x.k).slice(0, Math.max(8, o.width - 30)), Math.max(8, o.width - 30))} ${pad(cyan(usd(x.costo)), 10)} ${dim(fmtN(x.totale) + ' tok')}`)
    out.push('')
  }
  return out
}

async function caricaCosti(): Promise<Costi> {
  await prezzi.caricaPrezzi()
  archivio.aggiorna()
  const cx = archivio.connect()
  try {
    const a = Date.now() / 1000 + 1, da = a - 30 * 86400
    return { riepilogo: analisi.riepilogo(cx, da, a), modelli: analisi.perModello(cx, da, a).slice(0, 6), progetti: analisi.perProgetto(cx, da, a).slice(0, 8) }
  } finally {
    cx.close()
  }
}

const langDelSistema = (): Lang => (Intl.DateTimeFormat().resolvedOptions().locale.startsWith('it') ? 'it' : 'en')

export async function tui(opts: { once?: boolean; costs?: boolean } = {}): Promise<void> {
  const lang = langDelSistema()
  const w = () => process.stdout.columns || 80
  if (opts.once || !process.stdin.isTTY || !process.stdout.isTTY) {
    const righe = opts.costs ? renderCosti(await caricaCosti(), { width: w(), lang }) : renderLimiti(api(), { width: w(), lang, now: new Date() })
    console.log(righe.join('\n'))
    return
  }
  let vista: 1 | 2 = opts.costs ? 2 : 1
  let costi: Costi | null = null
  let dati: Dati = {}
  let errore = ''
  const disegna = () => {
    const corpo = vista === 1 ? renderLimiti(dati, { width: w(), lang, now: new Date() }) : renderCosti(costi, { width: w(), lang })
    const ric = dati['ricevuto'] ? `${T[lang].received} ${new Date(dati['ricevuto']).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}` : ''
    const righe = [bold(cyan('Avanzo')) + dim('  ' + ric), '', ...corpo, '', errore ? red(errore) : dim(T[lang].keys)]
    process.stdout.write('\x1b[H\x1b[2J' + righe.join('\n'))
  }
  const aggiorna = async () => {
    try {
      dati = api()
      if (vista === 2) costi = await caricaCosti()
      errore = ''
    } catch (e) {
      errore = String((e as Error).message)
    }
    disegna()
  }
  const esci = () => {
    clearInterval(timer)
    process.stdin.setRawMode(false)
    process.stdout.write('\x1b[?25h\x1b[?1049l')
    process.exit(0)
  }
  process.stdout.write('\x1b[?1049h\x1b[?25l')
  process.stdin.setRawMode(true)
  process.stdin.resume()
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (k: string) => {
    if (k === 'q' || k === '\x03') esci()
    else if (k === 'r') void aggiorna()
    else if (k === '1' || k === '2') { vista = k === '1' ? 1 : 2; disegna(); void aggiorna() }
  })
  process.stdout.on('resize', disegna)
  const timer = setInterval(() => void aggiorna(), 30_000)
  await aggiorna()
  await new Promise(() => {}) // finché non si esce con q
}
