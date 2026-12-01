// Token usati: totali per periodo e per giorno, sopra l'archivio delle trascrizioni (archivio.ts).
import { readFileSync, renameSync } from 'node:fs'
import * as archivio from './archivio.ts'
import { dateKey, writeAtomic } from './util.ts'

export type Totali = { input: number; output: number; cache_scritta: number; cache_letta: number; totale: number }

/** Tutte le risposte archiviate; legge solo ciò che è nuovo. */
export function entries(): archivio.Entry[] {
  archivio.aggiorna()
  return archivio.entries()
}

/** Somma dei token con timestamp in [a, b). */
export function total(es: archivio.Entry[], a: number, b = Infinity): Totali {
  const s = [0, 0, 0, 0]
  for (const [ts, c] of es) if (a <= ts && ts < b) for (let i = 0; i < 4; i++) s[i]! += c[i]!
  return { input: s[0]!, output: s[1]!, cache_scritta: s[2]!, cache_letta: s[3]!, totale: s[0]! + s[1]! + s[2]! + s[3]! }
}

/** Token per giorno (ora locale), con la stessa ripartizione di total(). */
export function daily(es: archivio.Entry[]): Record<string, Totali> {
  const by = new Map<string, archivio.Entry[]>()
  for (const e of es) {
    const k = dateKey(new Date(e[0] * 1000))
    by.set(k, [...(by.get(k) ?? []), e])
  }
  return Object.fromEntries([...by].map(([d, v]) => [d, total(v, 0)]))
}

/**
 * Unisce i totali giornalieri a quelli salvati in `path` e li riscrive se cambiati. Per ogni giorno vince
 * il totale più alto: Claude Code cancella le trascrizioni dopo qualche settimana e il primo giorno è parziale.
 */
export function keep(path: string, days: Record<string, Totali>): ({ data: string } & Totali)[] {
  let saved: Record<string, Totali> = {}
  try {
    saved = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === undefined) { // file illeggibile: lo si mette da parte invece di sovrascrivere lo storico
      renameSync(path, path + '.corrotto')
    }
  }
  const merged = { ...saved }
  for (const [d, t] of Object.entries(days)) if (t.totale >= (merged[d]?.totale ?? -1)) merged[d] = t
  if (JSON.stringify(merged) !== JSON.stringify(saved)) writeAtomic(path, JSON.stringify(merged, null, 1))
  return Object.entries(merged).sort(([a], [b]) => (a < b ? -1 : 1)).map(([data, t]) => ({ data, ...t }))
}
