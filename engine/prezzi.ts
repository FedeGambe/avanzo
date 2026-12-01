// Prezzi dei modelli Claude per token (dollari, prezzi API pubblici: una stima, non una fattura).
// Fonte: tabella LiteLLM da GitHub, in cache 24 h in ~/.avanzo/prezzi.json. Senza rete si usa la cache
// anche se vecchia, e in mancanza anche di quella la tabella incorporata. Un modello senza prezzo dà null.
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { DATA, loadJson, writeAtomic } from './util.ts'

const URL = 'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json'
const CACHE = join(DATA, 'prezzi.json')
const TTL = 24 * 3600_000

const CAMPI = ['input_cost_per_token', 'output_cost_per_token', 'cache_creation_input_token_cost',
  'cache_read_input_token_cost', 'cache_creation_input_token_cost_above_1hr'] as const
export type Prezzo = Partial<Record<(typeof CAMPI)[number], number>>

const p = (...v: number[]): Prezzo => Object.fromEntries(CAMPI.map((c, i) => [c, v[i]! / 1e6])) // $/Mtok → $/token

// Ripiego offline (LiteLLM, 30/11/2026): per Claude Code ormai bastano questi.
export const INCORPORATA: Record<string, Prezzo> = {
  'claude-opus-5-5': p(4, 20, 5, 0.2, 8),
  'claude-sonnet-5-5': p(2, 10, 2.5, 0.1, 4),
  'claude-sonnet-5': p(2, 10, 2.5, 0.2, 4),
  'claude-sonnet-4-5': p(3, 15, 3.75, 0.3, 6),
  'claude-haiku-5-5': p(0.1, 0.5, 0.125, 0.01, 0.2),
}

let tab: { at: number; t: Record<string, Prezzo> } = { at: 0, t: INCORPORATA }

/** Per i test: usa solo questa tabella (più l'incorporata), senza rete né cache. */
export function usaPrezzi(t: Record<string, Prezzo> = {}): void {
  tab = { at: Date.now(), t: { ...INCORPORATA, ...t } }
}

async function scarica(): Promise<Record<string, Prezzo>> {
  const r = await fetch(URL, { signal: AbortSignal.timeout(5000) })
  const tutto = (await r.json()) as Record<string, Record<string, number>>
  return Object.fromEntries(Object.entries(tutto)
    .filter(([k, v]) => k.includes('claude') && v && typeof v === 'object')
    .map(([k, v]) => [k, Object.fromEntries(CAMPI.filter(c => c in v).map(c => [c, v[c]]))]))
}

/** Da chiamare (e attendere) prima di costo(): carica cache o rete, mai oltre una volta all'ora. */
export async function caricaPrezzi(): Promise<void> {
  if (Date.now() - tab.at < 3600_000) return
  let t: Record<string, Prezzo> | null = null
  try {
    if (Date.now() - statSync(CACHE).mtimeMs <= TTL) t = loadJson<Record<string, Prezzo> | null>(CACHE, null)
  } catch { /* nessuna cache */ }
  if (!t) {
    try {
      t = await scarica()
      writeAtomic(CACHE, JSON.stringify(t))
    } catch { // rete assente o risposta illeggibile: cache vecchia, poi tabella incorporata
      t = loadJson<Record<string, Prezzo>>(CACHE, {})
    }
  }
  usaPrezzi(t)
}

function* chiavi(modello: string) {
  yield modello
  const m = modello.replace(/^(?:[a-z]{2}\.|global\.)?(?:anthropic[./])?/, '') // us.anthropic.claude-… su Bedrock
  yield m
  const s = m.replace(/(-\d{8}|@\d{8})(-v\d+:\d+)?$/, '') // suffisso di data
  yield s
  yield 'anthropic/' + s
}

export function prezzo(modello: string): Prezzo | null {
  for (const k of chiavi(modello)) if (Object.hasOwn(tab.t, k)) return tab.t[k]!
  return null
}

export function costo(modello: string, input: number, output: number, cw5m: number, cw1h: number, letta: number): number | null {
  const pr = prezzo(modello)
  if (!pr || pr.input_cost_per_token === undefined) return null
  const i = pr.input_cost_per_token
  return input * i + output * (pr.output_cost_per_token ?? 0)
    + cw5m * (pr.cache_creation_input_token_cost ?? i * 1.25)
    + cw1h * (pr.cache_creation_input_token_cost_above_1hr ?? i * 2)
    + letta * (pr.cache_read_input_token_cost ?? i * 0.1)
}
