import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as plan from './plan.ts'
import { isoLocal } from './util.ts'

const cfg: plan.Cfg = { giorni: [0, 1, 2, 3, 4], fasce: [['08:30', '13:00'], ['14:30', '17:30']], ping_da: '05:00' }
const D = (m: number, d: number, h = 0, mi = 0) => new Date(2026, m - 1, d, h, mi)
const S = (m: number, d: number, h: number, kind: string, pct: number, reset: Date): plan.Campione => ({ t: isoLocal(D(m, d, h)), kind, pct, resetsAt: isoLocal(reset) })

test('piano 5h', () => {
  const p = plan.bestPing(cfg)
  assert.equal(p.finestre.length, 3)
  assert.equal(p.finestre_senza_ping, 2)
  assert.equal(plan.overlap(plan.fasceMin(cfg), plan.hm('06:00'), plan.hm('11:00')), 150)
  assert.throws(() => plan.hm(''))
})

test('previsione settimana', () => {
  const reset = D(11, 30), now = D(11, 25, 12) // lunedì, mercoledì
  const f = plan.forecast(cfg, 40, reset, now)
  assert.equal(f.ore_lavoro_fatte, 18.5) // 7.5 + 7.5 + 3.5
  assert.equal(f.ore_lavoro_rimaste, 19) // 1 + 3 + 7.5 + 7.5
  assert.ok(f.previsto_al_reset > 80 && f.esaurito_il === null)
  assert.equal(f.curva.at(-1)![2], 100) // il budget arriva a 100 al reset
  // oggi alle 9:00 era al 34%, ora (12:00) al 40%: 6 punti in 3 ore di lavoro
  const st = [S(11, 24, 10, 'seven_day', 10, reset), S(11, 25, 9, 'seven_day', 34, reset)]
  assert.equal(plan.rateToday(cfg, st, 40, reset, now), 2)
})

test('sessione 5h', () => {
  // sessione 12:00-17:00, adesso 13:30 al 30%: lavorato 12-13 = 60 min (0.5%/min), restano 14:30-17:00 = 150 min
  const f5 = plan.forecast5h(cfg, 30, D(11, 25, 17), D(11, 25, 13, 30))
  assert.equal(f5.al_reset, 105)
  assert.ok(f5.esaurito_il!.startsWith('2026-11-25T16:50'), f5.esaurito_il!)
  const fn = plan.forecast5h(cfg, 30, D(11, 25, 23), D(11, 25, 20)) // fuori fascia la curva è piatta
  assert.equal(fn.al_reset, 30)
  assert.equal(fn.esaurito_il, null)
})

test('uso giornaliero', () => {
  const r = '2026-11-30T00:00:00+01:00'
  const c = (t: string, pct: number, resetsAt = r): plan.Campione => ({ t, kind: 'seven_day', pct, resetsAt })
  const st = [c('2026-11-24T10:00:00+01:00', 10), c('2026-11-24T12:00:00+01:00', 15),
    { ...c('2026-11-25T09:00:00+01:00', 50), kind: 'five_hour' }, c('2026-11-25T09:00:00+01:00', 20),
    c('2026-11-25T11:00:00+01:00', 24), c('2026-11-30T09:00:00+01:00', 3, '2026-12-07T00:00:00+01:00')]
  // 24->25: salto di 5 a cavallo della notte, non attribuibile; il 25 conta solo 20->24
  assert.deepEqual(plan.dailyUsage(st), [{ data: '2026-11-24', punti: 5 }, { data: '2026-11-25', punti: 4 }, { data: '2026-11-30', punti: 3 }])
})

test('finestre di oggi', () => {
  const five = (t: string, pct: number, resetsAt: string): plan.Campione => ({ t, kind: 'five_hour', pct, resetsAt })
  const st = [five(isoLocal(D(11, 25, 8, 45)), 8, '2026-11-25T09:00:00.000Z'), five(isoLocal(D(11, 25, 9, 30)), 20, '2026-11-25T09:00:00.000Z'),
    five(isoLocal(D(11, 25, 11)), 5, '2026-11-25T15:10:00.000Z')]
  const wt = plan.windowsToday(st, D(11, 25, 12)).map(w => +new Date(w))
  assert.deepEqual(wt, [Date.UTC(2026, 10, 25, 4, 0), Date.UTC(2026, 10, 25, 10, 10)])
})

test('ritmo di consumo', () => {
  const r = D(11, 30)
  // 08:00 al 40 (base), 09:00 +2, 09:30 +1, poi fermo; il salto dopo il buco notturno non conta
  const st = [S(11, 25, 18, 'seven_day', 30, r), S(11, 26, 8, 'seven_day', 40, r), S(11, 26, 9, 'seven_day', 42, r),
    { ...S(11, 26, 9, 'seven_day', 43, r), t: isoLocal(D(11, 26, 9, 30)) }]
  const b = Object.fromEntries(plan.burnSeries(st, r, D(11, 26, 11)))
  assert.equal(b[isoLocal(D(11, 26, 8))], 0) // 30->40 dopo 14h di buco: ignorato
  assert.equal(b[isoLocal(D(11, 26, 9, 30))], 3) // 2 + 1 nell'ultima ora
  assert.equal(b[isoLocal(D(11, 26, 10))], 1) // il +2 delle 9:00 è uscito dalla finestra
  assert.equal(b[isoLocal(D(11, 26, 11))], 0) // fermo da più di un'ora
})
