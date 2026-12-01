// Analisi dei token sopra l'archivio (archivio.ts): query SQL e funzioni pure, nessuna rete.
// Tutte le funzioni ricevono una connessione e un periodo [da, a) in secondi epoch.
// I costi sono stime a prezzi API (prezzi.ts); un modello senza prezzo conta in `senza_prezzo`, non come $0.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { rows, type Cx } from './archivio.ts'
import * as prezzi from './prezzi.ts'
import { round } from './util.ts'

const CTX = 'input + cw_5m + cw_1h + cache_letta' // dimensione del contesto in una chiamata
const EDIT = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit'])
const PIANO = new Set(['ExitPlanMode', 'TodoWrite', 'TaskCreate', 'TaskUpdate', 'mcp__ccd_turn__update_plan'])
const ESPLORA = new Set(['Read', 'Grep', 'Glob', 'LS', 'WebFetch', 'WebSearch'])
const SHELL = new Set(['Bash', 'PowerShell'])
const TEST = /\b(pytest|unittest|jest|vitest|(npm|yarn|pnpm)( run)? test|go test|cargo test|dotnet test|mvn test)\b/
export const ATTIVITA = ['Codifica', 'Debug', 'Test', 'Esplorazione', 'Pianificazione', 'Delegazione', 'Shell e altro', 'Conversazione'] as const
const GRANDE = 10_000 // token: un singolo risultato di tool oltre questa soglia è "grosso"
const CONTESTO_ALTO = 150_000

type Riga = { k: any; chiamate: number; input: number; output: number; cache_scritta: number; cache_letta: number
  costo: number; senza_prezzo: number; totale?: number; [extra: string]: any }

const riga = (k: any): Riga => ({ k, chiamate: 0, input: 0, output: 0, cache_scritta: 0, cache_letta: 0, costo: 0, senza_prezzo: 0 })

function somma(r: Riga, modello: string, n: number, i: number, o: number, c5: number, c1: number, letta: number): void {
  r.chiamate += n; r.input += i; r.output += o; r.cache_scritta += c5 + c1; r.cache_letta += letta
  const c = prezzi.costo(modello, i, o, c5, c1, letta)
  if (c === null) r.senza_prezzo += n
  else r.costo += c
}

function fine(r: Riga): Riga {
  r.totale = r.input + r.output + r.cache_scritta + r.cache_letta
  r.costo = round(r.costo, 4)
  return r
}

/** Token e costo per `chiave` (espressione SQL fissa, mai input dell'utente), ordinati per costo. */
function gruppo(cx: Cx, chiave: string, da: number, a: number, dove = ''): Riga[] {
  const out = new Map<any, Riga>()
  for (const [k, m, ...v] of rows(cx,
    `SELECT ${chiave}, modello, count(*), sum(input), sum(output), sum(cw_5m), sum(cw_1h), sum(cache_letta) ` +
    `FROM chiamate WHERE ts >= ? AND ts < ? ${dove} GROUP BY 1, 2`, da, a)) {
    if (!out.has(k)) out.set(k, riga(k))
    somma(out.get(k)!, m, ...(v as [number, number, number, number, number, number]))
  }
  return [...out.values()].map(fine).sort((x, y) => y.costo - x.costo || y.totale! - x.totale!)
}

export const perModello = (cx: Cx, da: number, a: number) => gruppo(cx, 'modello', da, a)
export const perProgetto = (cx: Cx, da: number, a: number) => gruppo(cx, 'progetto', da, a)
export const perBranch = (cx: Cx, da: number, a: number) => gruppo(cx, "COALESCE(branch, '?')", da, a)
export const perSkill = (cx: Cx, da: number, a: number) => gruppo(cx, 'skill', da, a, 'AND skill IS NOT NULL')
export const perMcp = (cx: Cx, da: number, a: number) => gruppo(cx, 'mcp', da, a, 'AND mcp IS NOT NULL')
export const perGiorno = (cx: Cx, da: number, a: number) =>
  gruppo(cx, "strftime('%Y-%m-%d', ts, 'unixepoch', 'localtime')", da, a).sort((x, y) => (x.k < y.k ? -1 : 1))

export function riepilogo(cx: Cx, da: number, a: number): Riga {
  const t = riga('tot')
  for (const r of perModello(cx, da, a)) {
    for (const k of ['chiamate', 'input', 'output', 'cache_scritta', 'cache_letta', 'costo', 'senza_prezzo'] as const) t[k] += r[k]
  }
  t['sessioni'] = rows(cx, 'SELECT count(DISTINCT sessione) FROM chiamate WHERE ts >= ? AND ts < ?', da, a)[0]![0]
  t['giorni'] = rows(cx, "SELECT count(DISTINCT strftime('%Y-%m-%d', ts, 'unixepoch', 'localtime')) FROM chiamate WHERE ts >= ? AND ts < ?", da, a)[0]![0]
  t['riletture'] = t.cache_scritta ? round(t.cache_letta / t.cache_scritta, 1) : 0 // quante volte si rilegge ciò che si è scritto
  t['contesto_medio'] = t.chiamate ? round((t.input + t.cache_scritta + t.cache_letta) / t.chiamate) : 0
  return fine(t)
}

export function sessioni(cx: Cx, da: number, a: number, limite = 200): Riga[] {
  const out = new Map<string, Riga>()
  for (const [sid, m, ts0, ts1, side, ctx, prog, br, ...v] of rows(cx,
    `SELECT sessione, modello, min(ts), max(ts), sum(sidechain), max(${CTX}), max(progetto), max(branch), ` +
    'count(*), sum(input), sum(output), sum(cw_5m), sum(cw_1h), sum(cache_letta) ' +
    'FROM chiamate WHERE ts >= ? AND ts < ? GROUP BY 1, 2', da, a)) {
    let r = out.get(sid)
    if (!r) out.set(sid, r = { ...riga(sid), inizio: ts0, fine: ts1, sidechain: 0, contesto_max: 0, progetto: prog, branch: br })
    r['inizio'] = Math.min(r['inizio'], ts0); r['fine'] = Math.max(r['fine'], ts1)
    r['sidechain'] += side; r['contesto_max'] = Math.max(r['contesto_max'], ctx)
    somma(r, m, ...(v as [number, number, number, number, number, number]))
  }
  const lista = [...out.values()].map(fine).sort((x, y) => y.costo - x.costo || y.totale! - x.totale!).slice(0, limite)
  for (const r of lista) {
    r['durata_min'] = round((r['fine'] - r['inizio']) / 60)
    r['quota_subagent'] = r.chiamate ? round(r['sidechain'] / r.chiamate, 2) : 0
  }
  return lista
}

/** Dettaglio: curva del contesto (solo conversazione principale) e tool usati. */
export function sessione(cx: Cx, sid: string) {
  return {
    curva: rows(cx, `SELECT ts, ${CTX}, cw_5m + cw_1h FROM chiamate WHERE sessione = ? AND sidechain = 0 ORDER BY ts`, sid),
    tool: rows(cx, 'SELECT nome, count(*), sum(chars), sum(errore) FROM tool WHERE sessione = ? GROUP BY 1 ORDER BY 3 DESC LIMIT 12', sid)
      .map(([k, chiamate, ch, errori]) => ({ k, chiamate, token: round(ch / 4), errori })),
    turni: rows(cx, 'SELECT count(*) FROM turni WHERE sessione = ?', sid)[0]![0] as number,
  }
}

/** Quanto testo ogni tool fa entrare nel contesto (token = caratteri / 4, una stima). */
export function tool(cx: Cx, da: number, a: number) {
  return rows(cx, 'SELECT nome, count(*), sum(chars), sum(errore), sum(chars > ?) FROM tool WHERE ts >= ? AND ts < ? GROUP BY 1 ORDER BY 3 DESC',
    GRANDE * 4, da, a).map(([k, c, ch, errori, grossi]) => ({ k, chiamate: c, token: round(ch / 4), medi: round(ch / 4 / c), errori, grossi }))
}

type Uso = [string, number, string | null] // nome, errore, comando

/**
 * (attività, ripetuto) di un turno, da [(nome, errore, comando)] in ordine di tempo. Regole deterministiche:
 * Delegazione se parte un subagent; con modifiche ai file, Debug se prima di una modifica un tool è fallito
 * (si è dovuto correggere), altrimenti Codifica; poi Pianificazione, Test, Esplorazione, Shell e altro.
 */
export function classifica(tools: Uso[]): [(typeof ATTIVITA)[number], boolean] {
  const nomi = new Set(tools.map(t => t[0]))
  if (!tools.length) return ['Conversazione', false]
  if (nomi.has('Task') || nomi.has('Agent')) return ['Delegazione', false]
  if ([...nomi].some(n => EDIT.has(n))) {
    let fallito = false
    for (const [n, err] of tools) {
      if (EDIT.has(n) && fallito) return ['Debug', true]
      fallito = fallito || Boolean(err)
    }
    return ['Codifica', false]
  }
  if ([...nomi].some(n => PIANO.has(n))) return ['Pianificazione', false]
  if (tools.some(([n, , c]) => SHELL.has(n) && c && TEST.test(c))) return ['Test', false]
  if ([...nomi].every(n => ESPLORA.has(n))) return ['Esplorazione', false]
  return ['Shell e altro', false]
}

/** Ultimo indice con v[i] <= x (bisect_right - 1). */
function ultimoFino(v: number[], x: number): number {
  let lo = 0, hi = v.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (v[mid]! <= x) lo = mid + 1; else hi = mid }
  return lo - 1
}

/** Costo e numero di turni per categoria, più la quota di modifiche riuscite al primo colpo (one-shot). */
export function attivita(cx: Cx, da: number, a: number) {
  const turni = new Map(rows(cx, 'SELECT uuid, sessione, ts FROM turni WHERE ts >= ? AND ts < ?', da, a).map(([u, s, ts]) => [u as string, [s as string, ts as number] as const]))
  const perTurno = new Map<string, Uso[]>([...turni.keys()].map(u => [u, []]))
  for (const [t, n, err, cmd] of rows(cx, 'SELECT turno, nome, errore, cmd FROM tool WHERE ts >= ? AND ts < ? ORDER BY ts', da, a)) {
    perTurno.get(t)?.push([n, err, cmd])
  }
  const cat = new Map([...perTurno].map(([u, t]) => [u, classifica(t)]))
  const inizi = new Map<string, [number, string][]>()
  for (const [u, [s, ts]] of [...turni].sort((x, y) => x[1][1] - y[1][1])) inizi.set(s, [...(inizi.get(s) ?? []), [ts, u]])
  const righe = Object.fromEntries(ATTIVITA.map(k => [k, { ...riga(k), turni: 0 }]))
  for (const [c] of cat.values()) righe[c]!.turni++
  for (const [s, ts, m, n, ...v] of rows(cx,
    'SELECT sessione, ts, modello, 1, input, output, cw_5m, cw_1h, cache_letta FROM chiamate WHERE ts >= ? AND ts < ?', da, a)) {
    const lista = inizi.get(s)
    const i = lista ? ultimoFino(lista.map(x => x[0]), ts) : -1
    if (i >= 0) somma(righe[cat.get(lista![i]![1])![0]]!, m, n, ...(v as [number, number, number, number, number]))
  }
  const modifiche = [...cat.values()].filter(([c]) => c === 'Codifica' || c === 'Debug').map(([, r]) => r)
  return {
    categorie: ATTIVITA.map(k => fine(righe[k]!)),
    turni_modifica: modifiche.length,
    one_shot: modifiche.length ? round(1 - modifiche.filter(Boolean).length / modifiche.length, 3) : null,
  }
}

function mcpConfigurati(): string[] {
  try {
    return Object.keys(JSON.parse(readFileSync(join(homedir(), '.claude.json'), 'utf8')).mcpServers ?? {}).sort()
  } catch {
    return []
  }
}

/** Cosa consuma token senza valore. Ogni voce: id (i testi stanno nell'interfaccia), parametri `p`, risparmio stimato. */
export function ottimizza(cx: Cx, da: number, a: number, mcpCfg: string[] = mcpConfigurati()) {
  const out: { id: string; p: Record<string, any>; token: number | null; costo: number | null; voci: { k: string; n?: number; v: number | null }[] }[] = []
  const rile = rows(cx,
    "SELECT file_path, count(*) n, sum(chars) FROM tool WHERE nome = 'Read' AND file_path IS NOT NULL AND ts >= ? AND ts < ? " +
    'GROUP BY sessione, file_path HAVING n >= 3', da, a)
  if (rile.length) {
    const voci = rile.map(([f, n, ch]) => [round(ch / 4 * (n - 1) / n), basename(String(f).replaceAll('\\', '/')), n] as const)
      .sort((x, y) => y[0] - x[0] || (x[1] < y[1] ? 1 : -1))
    out.push({ id: 'riletture', p: { n: rile.length }, token: voci.reduce((s, v) => s + v[0], 0), costo: null,
      voci: voci.slice(0, 8).map(([t, k, n]) => ({ k, n, v: t })) })
  }
  const grossi = rows(cx, 'SELECT nome, count(*), sum(chars / 4 - ?) FROM tool WHERE chars > ? AND ts >= ? AND ts < ? GROUP BY 1 ORDER BY 3 DESC',
    GRANDE, GRANDE * 4, da, a)
  if (grossi.length) {
    out.push({ id: 'grossi', p: { n: grossi.reduce((s, g) => s + g[1], 0), k: Math.floor(GRANDE / 1000) }, token: grossi.reduce((s, g) => s + g[2], 0), costo: null,
      voci: grossi.slice(0, 8).map(([k, n, v]) => ({ k, n, v })) })
  }
  const alto = riga('alto')
  for (const [m, ...v] of rows(cx,
    'SELECT modello, count(*), sum(input), sum(output), sum(cw_5m), sum(cw_1h), sum(cache_letta) FROM chiamate ' +
    `WHERE sidechain = 0 AND ${CTX} > ? AND ts >= ? AND ts < ? GROUP BY 1`, CONTESTO_ALTO, da, a)) {
    somma(alto, m, ...(v as [number, number, number, number, number, number]))
  }
  if (alto.chiamate) {
    const sess = rows(cx, `SELECT count(DISTINCT sessione) FROM chiamate WHERE sidechain = 0 AND ${CTX} > ? AND ts >= ? AND ts < ?`, CONTESTO_ALTO, da, a)[0]![0]
    out.push({ id: 'contesto', p: { calls: alto.chiamate, n: sess, k: Math.floor(CONTESTO_ALTO / 1000) }, token: null, costo: round(alto.costo, 2), voci: [] })
  }
  let oraCosto = 0, oraTok = 0
  for (const [m, , c1] of rows(cx, 'SELECT modello, sum(cw_5m), sum(cw_1h) FROM chiamate WHERE ts >= ? AND ts < ? GROUP BY 1', da, a)) {
    const p = prezzi.prezzo(m)
    const w = p?.cache_creation_input_token_cost, h = p?.cache_creation_input_token_cost_above_1hr
    if (p && c1 && w !== undefined && h !== undefined) {
      oraCosto += c1 * (h - w)
      oraTok += c1
    }
  }
  if (oraCosto > 0) out.push({ id: 'cache1h', p: { n: oraTok }, token: null, costo: round(oraCosto, 2), voci: [] })
  const usati = new Set<string>()
  for (const [n] of rows(cx, "SELECT DISTINCT nome FROM tool WHERE nome LIKE 'mcp__%' AND ts >= ? AND ts < ?", da, a)) {
    const parti = String(n).split('__')
    if (parti.length >= 3) usati.add(parti[1]!)
  }
  for (const [m] of rows(cx, 'SELECT DISTINCT mcp FROM chiamate WHERE mcp IS NOT NULL AND ts >= ? AND ts < ?', da, a)) usati.add(m)
  const mai = mcpCfg.filter(s => !usati.has(s))
  if (mai.length) out.push({ id: 'mcp', p: { list: mai.join(', ') }, token: null, costo: null, voci: mai.map(k => ({ k, v: null })) })
  return out
}
