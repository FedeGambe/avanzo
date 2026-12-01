import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

// I dati stanno fuori dal repo: la cache del plugin viene sostituita a ogni aggiornamento.
export const DATA = process.env['AVANZO_DATA'] || join(homedir(), '.avanzo')

const pad = (n: number) => String(n).padStart(2, '0')

/** Data locale YYYY-MM-DD. */
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** ISO con l'offset locale (come l'isoformat della versione 0.2): i giorni si leggono dai primi 10 caratteri. */
export function isoLocal(d: Date): string {
  const off = -d.getTimezoneOffset()
  const a = Math.abs(off)
  return `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${off < 0 ? '-' : '+'}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
}

/** Come round() di Python: a metà vince il pari (2.5 → 2). */
export const round = (x: number, n = 0) => {
  const y = x * 10 ** n, f = Math.floor(y), d = y - f
  return (d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f) / 10 ** n
}

export function loadJson<T>(path: string, def: T): T {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return def
  }
}

/** Scrive su un .tmp e poi lo scambia: un crash a metà non lascia il file vuoto o troncato. */
export function writeAtomic(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.${process.pid}.tmp`
  writeFileSync(tmp, text, 'utf8')
  renameSync(tmp, path)
}
