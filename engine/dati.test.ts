import assert from 'node:assert/strict'
import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, unlinkSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import * as analisi from './analisi.ts'
import * as archivio from './archivio.ts'
import * as prezzi from './prezzi.ts'
import * as tokens from './tokens.ts'

prezzi.usaPrezzi() // niente rete: solo la tabella incorporata

test('prezzi', () => {
  const c = prezzi.costo('claude-sonnet-5-5', 1e6, 1e6, 1e6, 1e6, 1e6)!
  assert.ok(Math.abs(c - (2 + 10 + 2.5 + 4 + 0.1)) < 1e-9, String(c))
  assert.equal(prezzi.prezzo('us.anthropic.claude-opus-5-5-20261001-v1:0'), prezzi.INCORPORATA['claude-opus-5-5']) // Bedrock e data
  assert.equal(prezzi.costo('modello-sconosciuto', 1, 1, 1, 1, 1), null)
})

test('token: totali, giorni, storico conservato', () => {
  const t0 = new Date(2026, 10, 27, 8).getTime() / 1000
  const es: archivio.Entry[] = [[t0, [2, 20, 100, 1000]], [t0 + 3600, [1, 5, 0, 0]]]
  assert.deepEqual(tokens.total(es, 0), { input: 3, output: 25, cache_scritta: 100, cache_letta: 1000, totale: 1128 })
  assert.equal(tokens.total(es, t0 + 1).totale, 6)
  const f = join(mkdtempSync(join(tmpdir(), 'avanzo-')), 'token_giorni.json')
  writeFileSync(f, '{"2026-10-01": {"totale": 50}, "2026-11-27": {"totale": 9999}}')
  const rows = tokens.keep(f, tokens.daily(es))
  assert.deepEqual(rows.map(r => r.data), ['2026-10-01', '2026-11-27']) // giorno vecchio conservato
  assert.equal(rows[1]!.totale, 9999) // trascrizione parziale non abbassa il salvato
  writeFileSync(f, '{"2026-10-01": {"tot') // file troncato: messo da parte, non perso
  tokens.keep(f, {})
  assert.ok(readFileSync(f + '.corrotto', 'utf8').startsWith('{"2026-10-01"'))
  assert.ok(!readdirSync(join(f, '..')).some(n => n.endsWith('.tmp')))
})

function archivioDiProva() {
  const tmp = mkdtempSync(join(tmpdir(), 'avanzo-'))
  const root = join(tmp, 'projects'), db = join(tmp, 'a.db')
  mkdirSync(join(root, 'proj'), { recursive: true })
  return { root, db, f: join(root, 'proj', 's1.jsonl') }
}

test('archivio: incrementale, duplicati, file cancellato', () => {
  const { root, db, f } = archivioDiProva()
  const a = (i: number, rid: string, out: number, extra: object = {}) => ({
    type: 'assistant', timestamp: `2026-11-27T07:00:0${i}Z`, requestId: rid, sessionId: 's1', cwd: 'C:\\x\\mio-progetto', gitBranch: 'main', uuid: `a${i}`,
    message: { id: 'm' + rid, model: 'claude-sonnet-5-5', usage: { input_tokens: 2, output_tokens: out, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000,
      cache_creation: { ephemeral_5m_input_tokens: 60, ephemeral_1h_input_tokens: 40 } }, ...extra } })
  const tool = { content: [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: 'a.py' } }] }
  const utente = { type: 'user', timestamp: '2026-11-27T07:00:00Z', sessionId: 's1', uuid: 'u1', message: { content: 'ciao' } }
  const esito = { type: 'user', timestamp: '2026-11-27T07:00:03Z', sessionId: 's1', uuid: 'u2',
    message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: 'x'.repeat(40) }] } }
  const righe = [utente, a(1, 'r1', 10, tool), a(2, 'r1', 20, tool), esito] // a(2) = duplicato di streaming di a(1)
  writeFileSync(f, righe.map(r => JSON.stringify(r)).join('\n') + '\n')
  assert.equal(archivio.aggiorna(root, db), 1)
  const es = archivio.entries(db)
  assert.deepEqual(es.map(e => e[1]), [[2, 20, 100, 1000]]) // duplicato tenuto una volta, l'ultimo
  const cx = archivio.connect(db)
  assert.deepEqual(archivio.rows(cx, 'SELECT progetto, branch, cw_5m, cw_1h FROM chiamate'), [['mio-progetto', 'main', 60, 40]])
  assert.deepEqual(archivio.rows(cx, 'SELECT nome, file_path, chars, errore, turno FROM tool'), [['Read', 'a.py', 40, 1, 'u1']])
  assert.equal(archivio.rows(cx, 'SELECT count(*) FROM turni')[0]![0], 1) // il tool_result non è un turno
  cx.close()
  assert.equal(archivio.aggiorna(root, db), 0) // nulla di nuovo: nessun file riletto
  appendFileSync(f, JSON.stringify(a(5, 'r2', 7)) + '\n' + '{"type":"assis') // l'ultima riga è incompleta e non conta ancora
  assert.equal(archivio.aggiorna(root, db), 1)
  assert.equal(archivio.entries(db).length, 2)
  unlinkSync(f) // Claude Code cancella la trascrizione: i dati restano
  assert.equal(archivio.aggiorna(root, db), 0)
  assert.equal(archivio.entries(db).length, 2)
  assert.ok(existsSync(db))
})

test('analisi: classificazione turni', () => {
  const c = analisi.classifica
  assert.deepEqual(c([]), ['Conversazione', false])
  assert.deepEqual(c([['Read', 0, null], ['Edit', 0, null]]), ['Codifica', false])
  assert.deepEqual(c([['Bash', 1, 'x'], ['Edit', 0, null]]), ['Debug', true]) // fallito, poi corretto
  assert.deepEqual(c([['Edit', 0, null], ['Bash', 1, 'x']]), ['Codifica', false]) // l'errore dopo l'ultima modifica non è una correzione
  assert.deepEqual(c([['Bash', 0, 'python -m pytest -q']]), ['Test', false])
  assert.deepEqual(c([['Read', 0, null], ['Grep', 0, null]]), ['Esplorazione', false])
  assert.deepEqual(c([['Task', 0, null], ['Edit', 0, null]]), ['Delegazione', false])
  assert.deepEqual(c([['ExitPlanMode', 0, null]]), ['Pianificazione', false])
  assert.deepEqual(c([['Bash', 0, 'ls']]), ['Shell e altro', false])
})

test('analisi: riepilogo, sessioni, tool, attività, ottimizza', () => {
  const { db } = archivioDiProva()
  const cx = archivio.connect(db)
  const M = 'claude-sonnet-5-5'
  ;[[100, 's1', 1_000_000], [200, 's1', 200_000], [300, 's2', 10]].forEach(([ts, ses, cr], i) => {
    cx.prepare('INSERT INTO chiamate VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(`m${i}`, 'r', ts as number, ses as string, 'prog', 'main', M, 0, null, null, i === 0 ? 'playwright' : null, 10, 5, 100, 0, cr as number)
  })
  cx.exec("INSERT INTO chiamate VALUES('x','r',250,'s1','prog','main','modello-ignoto',1,NULL,NULL,NULL,1,1,0,0,0)")
  cx.exec("INSERT INTO turni VALUES('u1','s1',90,5)")
  for (let i = 0; i < 3; i++) { // stesso file letto tre volte, 4000 caratteri (1000 token) ciascuna
    cx.prepare('INSERT INTO tool VALUES(?,?,?,?,?,?,?,?,?)').run(`t${i}`, 110 + i, 's1', 'u1', 'Read', 'C:/x/a.py', null, 4000, 0)
  }
  cx.exec("INSERT INTO tool VALUES('t9',150,'s1','u1','Edit',NULL,NULL,0,0)")
  const r = analisi.riepilogo(cx, 0, 1000)
  assert.ok(r.chiamate === 4 && r['sessioni'] === 2 && r.senza_prezzo === 1, JSON.stringify(r)) // il modello ignoto non vale $0
  assert.equal(analisi.sessioni(cx, 0, 1000)[0]!.k, 's1')
  assert.deepEqual(analisi.sessione(cx, 's1').curva[0]!.slice(0, 2), [100, 10 + 100 + 1_000_000]) // il subagent non è nella curva
  assert.ok(analisi.tool(cx, 0, 1000)[0]!.k === 'Read' && analisi.tool(cx, 0, 1000)[0]!.medi === 1000)
  const at = analisi.attivita(cx, 0, 1000)
  assert.ok(at.categorie[0]!.turni === 1 && at.one_shot === 1 && at.categorie[0]!.chiamate >= 2, JSON.stringify(at))
  const o = Object.fromEntries(analisi.ottimizza(cx, 0, 1000, ['playwright', 'jupyter']).map(x => [x.id, x]))
  assert.ok(o['riletture']!.token === 2000 && o['contesto']!.costo! > 0, JSON.stringify(o)) // 3 letture da 1000: 2 sono di troppo
  assert.deepEqual(o['mcp']!.voci.map(v => v.k), ['jupyter'])
  cx.close()
})
