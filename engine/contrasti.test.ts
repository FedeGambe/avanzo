// Contrasti WCAG dei token di src/style.css, in entrambi i temi.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const css = readFileSync(join(import.meta.dirname, '../src/style.css'), 'utf8')
const tok = Object.fromEntries([...css.matchAll(/--([\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(m => [m[1]!, [m[2]!, m[3]!]]))
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const lum = (c: number[]) => {
  const [r, g, b] = c.map(x => x / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrasto = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}

const TESTO: [string, string][] = ['ink', 'ink-2', 'pen-ink', 'ok', 'warn', 'bad'].flatMap(f => ['paper', 'page'].map(b => [f, b] as [string, string]))
TESTO.push(['ink', 'rule-soft'], ['ink', 'rule'], ['ink-2', 'rule-soft'], ['on-pen', 'pen'])
const FORME: [string, string][] = ['pen', 'pencil', 'cursor'].flatMap(f => ['paper', 'page'].map(b => [f, b] as [string, string]))
FORME.push(...Object.keys(tok).filter(f => /^[ct]-/.test(f)).map(f => [f, 'page'] as [string, string]))

test('contrasti WCAG dei token, tema chiaro e scuro', () => {
  const errori: string[] = []
  ;['chiaro', 'scuro'].forEach((tema, i) => {
    const c = Object.fromEntries(Object.entries(tok).map(([k, v]) => [k, rgb(v[i]!)]))
    const prove = [...TESTO.map(([f, b]) => [f, b, contrasto(c[f]!, c[b]!), 4.5] as const), ...FORME.map(([f, b]) => [f, b, contrasto(c[f]!, c[b]!), 3] as const)]
    for (const s of ['ok', 'warn', 'bad']) { // pillola del verdetto: testo sulla sua tinta all'8% (.pill in style.css)
      const tinta = c[s]!.map((a, k) => 0.08 * a + 0.92 * c['page']![k]!)
      prove.push([s, 'tinta', contrasto(c[s]!, tinta), 4.5] as const)
    }
    errori.push(...prove.filter(([, , r, m]) => r < m).map(([f, b, r, m]) => `${tema}: ${f} su ${b} ${r.toFixed(2)} < ${m}`))
  })
  assert.deepEqual(errori, [])
})
