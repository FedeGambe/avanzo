import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as plan from './plan.ts'
import { bar, renderCosti, renderLimiti, strip } from './tui.ts'

const cfg: plan.Cfg = { giorni: [0, 1, 2, 3, 4], fasce: [['08:30', '13:00'], ['14:30', '17:30']], ping_da: '05:00' }
const now = new Date(2026, 10, 25, 13, 30) // mercoledì
const tot = (n: number) => ({ input: n, output: 0, cache_scritta: 0, cache_letta: 0, totale: n })
const dati = {
  piano: plan.bestPing(cfg),
  sessione: plan.forecast5h(cfg, 30, new Date(2026, 10, 25, 17), now),
  settimana: { ...plan.forecast(cfg, 40, new Date(2026, 10, 30), now), ritmo_oggi: 2 },
  token: { oggi: tot(1500), sessione: tot(900), settimana: tot(2_500_000), giornaliero: [{ data: '2026-11-24', ...tot(1000) }, { data: '2026-11-25', ...tot(3000) }] },
}

test('barra: lunghezza fissa e colori', () => {
  assert.equal(strip(bar(50, 10)), '█████░░░░░')
  assert.equal(strip(bar(150, 4)), '████') // oltre il 100 non esce dal riquadro
  assert.ok(bar(95, 4).includes('\x1b[31m')) // rosso vicino al limite
})

test('vista limiti', () => {
  const txt = strip(renderLimiti(dati, { width: 80, lang: 'it', now }).join('\n'))
  assert.match(txt, /Sessione 5h/)
  assert.match(txt, /30% usato/)
  assert.match(txt, /finisci il/) // 30% a 0.5%/min di lavoro: finisce prima del reset
  assert.match(txt, /Settimana/)
  assert.match(txt, /2\.5M/) // token settimana abbreviati
  assert.match(strip(renderLimiti(dati, { width: 80, lang: 'en', now }).join('\n')), /5h session/)
})

test('senza dati sui limiti avvisa invece di rompersi', () => {
  assert.match(strip(renderLimiti({}, { width: 80, lang: 'it', now }).join('\n')), /Nessun dato sui limiti/)
})

test('vista costi', () => {
  const c = { riepilogo: { costo: 12.5, chiamate: 10, sessioni: 2, senza_prezzo: 1 }, modelli: [{ k: 'claude-sonnet-5-5', costo: 12.5, totale: 5000 }], progetti: [] }
  const txt = strip(renderCosti(c, { width: 80, lang: 'it' }).join('\n'))
  assert.match(txt, /\$12\.50/)
  assert.match(txt, /1 senza prezzo/)
  assert.match(strip(renderCosti(null, { width: 80, lang: 'it' }).join('')), /Carico/)
})
