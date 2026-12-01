// Logica del monitor: orario del "ping" per allineare le finestre da 5h all'orario di lavoro,
// e previsione del limite settimanale sui giorni lavorativi.
import { dateKey, isoLocal, round } from './util.ts'

export type Cfg = { giorni: number[]; fasce: [string, string][]; ping_da: string }
export type Campione = { t: string; kind: string; pct: number; resetsAt: string }
type Fascia = [number, number]
type Seg = [Date, Date]

export const WINDOW = 5 * 60 // finestra di sessione, minuti
const MIN = 60_000
const WEEK = 7 * 24 * 60 * MIN

export function hm(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s)
  if (!m) throw new Error(`orario non valido: ${s}`)
  return Number(m[1]) * 60 + Number(m[2])
}

export const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

export const fasceMin = (cfg: Cfg): Fascia[] =>
  cfg.fasce.map(([a, b]): Fascia => [hm(a), hm(b)]).sort((x, y) => x[0] - y[0] || x[1] - y[1])

// ---------------------------------------------------------------- piano 5h --
export const overlap = (fasce: Fascia[], a: number, b: number) =>
  fasce.reduce((s, [fs, fe]) => s + Math.max(0, Math.min(b, fe) - Math.max(a, fs)), 0)

/** Primo minuto di lavoro >= t (quando apri la finestra successiva). */
function nextWork(fasce: Fascia[], t: number): number | null {
  for (const [fs, fe] of fasce) if (t < fe) return Math.max(t, fs)
  return null
}

/** Finestre della giornata se fai il primo messaggio a `ping` e poi lavori di continuo. */
function simulate(fasce: Fascia[], ping: number) {
  const out: { inizio: string; fine: string; lavoro_min: number }[] = []
  for (let t: number | null = ping; t !== null; t = nextWork(fasce, t + WINDOW)) {
    const work = overlap(fasce, t, t + WINDOW)
    if (work) out.push({ inizio: fmt(t), fine: fmt(t + WINDOW), lavoro_min: work })
  }
  return out
}

const better = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! > b[i]!
  return false
}

/** Prova un ping ogni 15 minuti; vince chi dà più finestre in orario, poi la più equilibrata. */
export function bestPing(cfg: Cfg) {
  const fasce = fasceMin(cfg)
  const first = fasce[0]![0]
  let best: { score: number[]; ping: number; wins: ReturnType<typeof simulate> } | null = null
  for (let ping = Math.min(hm(cfg.ping_da), first); ping <= first; ping += 15) {
    const wins = simulate(fasce, ping)
    const score = [wins.length, Math.min(...wins.map(w => w.lavoro_min)), ping]
    if (!best || better(score, best.score)) best = { score, ping, wins }
  }
  return { ping: fmt(best!.ping), finestre: best!.wins, finestre_senza_ping: simulate(fasce, first).length }
}

// ---------------------------------------------------------- previsione 7g --
const at = (day: Date, min: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, min)

/** Spezzoni di orario di lavoro dentro [a, b), in ordine. */
export function* workSegments(cfg: Cfg, a: Date, b: Date): Generator<Seg> {
  const fasce = fasceMin(cfg)
  for (let day = new Date(a.getFullYear(), a.getMonth(), a.getDate()); day < b;
       day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
    if (!cfg.giorni.includes((day.getDay() + 6) % 7)) continue // 0 = lunedì
    for (const [fs, fe] of fasce) {
      const s = new Date(Math.max(+a, +at(day, fs)))
      const e = new Date(Math.min(+b, +at(day, fe)))
      if (s < e) yield [s, e]
    }
  }
}

export function workMinutes(cfg: Cfg, a: Date, b: Date): number {
  let m = 0
  for (const [s, e] of workSegments(cfg, a, b)) m += (+e - +s) / MIN
  return m
}

/** Istante in cui, da `a`, sono passati `minutes` di lavoro (null se oltre b). */
function afterWorkMinutes(cfg: Cfg, a: Date, b: Date, minutes: number): Date | null {
  for (const [s, e] of workSegments(cfg, a, b)) {
    const seg = (+e - +s) / MIN
    if (minutes <= seg) return new Date(+s + minutes * MIN)
    minutes -= seg
  }
  return null
}

/** Ritmo medio della settimana = % usata / ore di lavoro già passate. */
export function forecast(cfg: Cfg, pct: number, resetsAt: Date, now: Date) {
  const start = new Date(+resetsAt - WEEK)
  const done = workMinutes(cfg, start, now)
  const left = workMinutes(cfg, now, resetsAt)
  const rate = done > 0 ? pct / done : 0 // % per minuto di lavoro
  const budget = left > 0 ? (100 - pct) / left : 0

  const giorni: { data: string; fine_giornata: number }[] = []
  const curva: [string, number, number][] = [[isoLocal(now), pct, pct]]
  let cum = pct, bud = pct
  for (const [s, e] of workSegments(cfg, now, resetsAt)) {
    const mins = (+e - +s) / MIN
    curva.push([isoLocal(s), round(cum, 1), round(bud, 1)])
    cum += rate * mins
    bud += budget * mins
    curva.push([isoLocal(e), round(cum, 1), round(bud, 1)])
    const key = dateKey(s)
    const last = giorni.at(-1)
    if (last && last.data === key) last.fine_giornata = round(cum, 1)
    else giorni.push({ data: key, fine_giornata: round(cum, 1) })
  }

  const hit = rate > 0 && pct < 100 ? afterWorkMinutes(cfg, now, resetsAt, (100 - pct) / rate) : null
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59)
  return {
    pct: round(pct, 1),
    reset: isoLocal(resetsAt),
    ore_lavoro_fatte: round(done / 60, 1),
    ore_lavoro_rimaste: round(left / 60, 1),
    ritmo_ora: round(rate * 60, 2), // % per ora di lavoro, finora
    budget_ora: round(budget * 60, 2), // % per ora per arrivare a 100 giusto al reset
    a_fine_oggi_max: round(Math.min(100, pct + budget * workMinutes(cfg, now, todayEnd)), 1),
    previsto_al_reset: round(pct + rate * left, 1),
    esaurito_il: hit ? isoLocal(hit) : null,
    giorni,
    curva, // [t, proiezione al ritmo attuale, budget per arrivare a 100 al reset]
  }
}

/** % per ora di lavoro da oggi: dal primo campione di oggi della stessa settimana. null se < 15 minuti di lavoro. */
export function rateToday(cfg: Cfg, storico: Campione[], pct: number, resetsAt: Date, now: Date): number | null {
  for (const s of storico) {
    const t = new Date(s.t)
    const sameWeek = Math.abs(+new Date(s.resetsAt) - +resetsAt) < 3600_000
    if (s.kind === 'seven_day' && sameWeek && dateKey(t) === dateKey(now)) {
      const mins = workMinutes(cfg, t, now)
      return mins >= 15 ? round(((pct - s.pct) / mins) * 60, 2) : null
    }
  }
  return null
}

/** Finestra 5h in corso: ritmo e proiezione contano solo l'orario di lavoro, fuori fascia la curva è piatta. */
export function forecast5h(cfg: Cfg, pct: number, resetsAt: Date, now: Date) {
  const start = new Date(+resetsAt - WINDOW * MIN)
  // ponytail: se finora hai usato solo fuori fascia (done = 0) il ritmo è a orologio.
  const done = workMinutes(cfg, start, now) || (+now - +start) / MIN
  const rate = done > 0 ? pct / done : 0
  const hit = rate > 0 && pct < 100 ? afterWorkMinutes(cfg, now, resetsAt, (100 - pct) / rate) : null
  const curva: [string, number][] = [[isoLocal(now), pct]]
  let cum = pct
  for (const [s, e] of workSegments(cfg, now, resetsAt)) {
    curva.push([isoLocal(s), round(cum, 1)])
    cum += (rate * (+e - +s)) / MIN
    curva.push([isoLocal(e), round(cum, 1)])
  }
  return {
    pct: round(pct, 1),
    reset: isoLocal(resetsAt),
    esaurito_il: hit ? isoLocal(hit) : null,
    al_reset: round(pct + rate * workMinutes(cfg, now, resetsAt), 1),
    curva, // [t, proiezione]: sale solo dentro le fasce di lavoro
  }
}

/**
 * Ritmo di consumo della settimana in corso: punti saliti negli ultimi `window` minuti, in punti/ora,
 * a ogni campione e ogni 10 minuti. Un salto dopo un buco di più di `gapH` ore non conta.
 * ponytail: l'API dà percentuali intere, il ritmo va a scatti di 1 punto/finestra; O(punti × aumenti).
 */
export function burnSeries(storico: Campione[], resetsAt: Date, now: Date, window = 60, gapH = 6): [string, number][] {
  const samples = storico
    .filter(s => s.kind === 'seven_day' && Math.abs(+new Date(s.resetsAt) - +resetsAt) < 3600_000)
    .map(s => [+new Date(s.t), s.pct] as const)
  if (!samples.length) return []
  const inc: [number, number][] = []
  for (let i = 1; i < samples.length; i++) {
    const [t0, p0] = samples[i - 1]!, [t, p] = samples[i]!
    if (p > p0 && t - t0 < gapH * 3600_000) inc.push([t, p - p0])
  }
  const w = window * MIN, first = samples[0]![0], n = +now
  // ogni campione + griglia ogni 10 minuti solo dove non arrivano dati da 15 minuti + adesso
  const quiet = (g: number) => !samples.some(([t]) => g - t >= 0 && g - t < 15 * MIN)
  const times = new Set<number>(samples.map(([t]) => t))
  for (let k = 0; k <= Math.floor((n - first) / (10 * MIN)); k++) if (quiet(first + k * 10 * MIN)) times.add(first + k * 10 * MIN)
  if (quiet(n)) times.add(n)
  return [...times].sort((a, b) => a - b).filter(t => t <= n).map(t => [
    isoLocal(new Date(t)),
    round(inc.reduce((s, [ti, d]) => (t - w < ti && ti <= t ? s + d : s), 0) * 60 / window, 2),
  ])
}

/** Inizio effettivo (ISO) delle finestre 5h usate oggi: resetsAt - 5h (il reset è arrotondato, l'inizio approssimato). */
export function windowsToday(storico: Campione[], now: Date): string[] {
  const out: number[] = []
  for (const s of storico) {
    if (s.kind !== 'five_hour' || dateKey(new Date(s.t)) !== dateKey(now)) continue
    const start = +new Date(s.resetsAt) - WINDOW * MIN
    if (!out.length || Math.abs(start - out.at(-1)!) >= 3600_000) out.push(start)
  }
  return out.map(t => isoLocal(new Date(t)))
}

/**
 * Punti % consumati per giorno: somma degli aumenti tra campioni consecutivi. Il primo campione non conta,
 * e nemmeno un salto tra giorni diversi (buco nei dati): attribuirlo al giorno dopo gonfiava il ritmo.
 */
export function dailyUsage(storico: Campione[], kind = 'seven_day') {
  const out = new Map<string, number>()
  let prev: Campione | null = null
  for (const s of storico) {
    if (s.kind !== kind) continue
    if (prev) {
      const same = Math.abs(+new Date(s.resetsAt) - +new Date(prev.resetsAt)) < 3600_000
      if (same && s.t.slice(0, 10) !== prev.t.slice(0, 10)) {
        prev = s
        continue
      }
      const d = same ? s.pct - prev.pct : s.pct
      if (d > 0) out.set(s.t.slice(0, 10), (out.get(s.t.slice(0, 10)) ?? 0) + d)
    }
    prev = s
  }
  return [...out].sort(([a], [b]) => (a < b ? -1 : 1)).map(([data, v]) => ({ data, punti: round(v, 1) }))
}
