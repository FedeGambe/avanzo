// Archivio incrementale delle trascrizioni di Claude Code (~/.claude/projects/**/*.jsonl) in SQLite.
// Un solo parser per tutta l'app. Ogni file ricorda fin dove è stato letto: alle chiamate successive
// si legge solo la coda. Le righe già archiviate restano anche quando Claude Code cancella il file.
// Stesso schema della versione 0.2 (Python): legge e scrive lo stesso ~/.avanzo/archivio.db.
import { closeSync, mkdirSync, openSync, readSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, sep } from 'node:path'
import { DATA } from './util.ts'

export const PROJECTS = join(homedir(), '.claude', 'projects')
export const DB = join(DATA, 'archivio.db')

// caricato a runtime (non con import statico): così cli.ts può prima filtrare l'avviso "sperimentale" di Node
const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
export type Cx = InstanceType<typeof DatabaseSync>
export type Entry = [number, [number, number, number, number]]

const SCHEMA = `
CREATE TABLE IF NOT EXISTS file(path TEXT PRIMARY KEY, size INT, mtime REAL, offset INT);
CREATE TABLE IF NOT EXISTS chiamate(
  msg_id TEXT, request_id TEXT, ts REAL, sessione TEXT, progetto TEXT, branch TEXT, modello TEXT,
  sidechain INT, agent_id TEXT, skill TEXT, mcp TEXT,
  input INT, output INT, cw_5m INT, cw_1h INT, cache_letta INT,
  PRIMARY KEY(msg_id, request_id));
CREATE INDEX IF NOT EXISTS i_ch_ts ON chiamate(ts);
CREATE INDEX IF NOT EXISTS i_ch_ses ON chiamate(sessione);
CREATE TABLE IF NOT EXISTS tool(
  tool_use_id TEXT PRIMARY KEY, ts REAL, sessione TEXT, turno TEXT, nome TEXT, file_path TEXT, cmd TEXT,
  chars INT DEFAULT 0, errore INT DEFAULT 0);
CREATE INDEX IF NOT EXISTS i_tool_ts ON tool(ts);
CREATE INDEX IF NOT EXISTS i_tool_turno ON tool(turno);
CREATE TABLE IF NOT EXISTS turni(uuid TEXT PRIMARY KEY, sessione TEXT, ts REAL, prompt_chars INT);
CREATE INDEX IF NOT EXISTS i_turni_ses ON turni(sessione, ts);
`

export function connect(db = DB): Cx {
  mkdirSync(dirname(db), { recursive: true })
  const c = new DatabaseSync(db, { timeout: 30_000 })
  c.exec('PRAGMA journal_mode=WAL')
  c.exec(SCHEMA)
  return c
}

/** Righe come array (le query di analisi leggono per posizione). */
export function rows(cx: Cx, sql: string, ...params: (number | string | null)[]): any[][] {
  const st = cx.prepare(sql)
  st.setReturnArrays(true)
  return st.all(...params) as unknown as any[][]
}

const int = (v: unknown) => Math.trunc(Number(v) || 0)
const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Caratteri di un tool_result; le immagini non hanno testo, ne contano 5000 a stima. */
export function contentSize(content: unknown): number {
  if (typeof content === 'string') return content.length
  if (Array.isArray(content)) return content.reduce((s, p) => s + (isObj(p) ? String(p['text'] ?? '').length + (p['type'] === 'image' ? 5000 : 0) : 0), 0)
  return 0
}

// ponytail: nome della cartella di lavoro; due cartelle omonime in posti diversi si fondono
const progetto = (cwd: string | undefined, cartella: string) =>
  (cwd ?? '').replaceAll('\\', '/').replace(/\/+$/, '').split('/').at(-1) || cartella

/** Lunghezza del prompt se è un vero messaggio dell'utente (non un tool_result), altrimenti null. */
function testoUtente(content: unknown): number | null {
  if (typeof content === 'string') return content.length
  if (Array.isArray(content) && !content.some(p => isObj(p) && p['type'] === 'tool_result')) {
    const t = content.filter(p => isObj(p) && p['type'] === 'text').map(p => String(p['text'] ?? ''))
    return t.length ? t.reduce((s, x) => s + x.length, 0) : null
  }
  return null
}

function leggi(cx: Cx, righe: string[], cartella: string, turnoDi: Map<string, string | null>): void {
  const upTool = cx.prepare('UPDATE tool SET chars=?, errore=? WHERE tool_use_id=?')
  const insTurno = cx.prepare('INSERT OR IGNORE INTO turni VALUES(?,?,?,?)')
  const lastTurno = cx.prepare('SELECT uuid FROM turni WHERE sessione=? ORDER BY ts DESC LIMIT 1')
  const insTool = cx.prepare('INSERT OR IGNORE INTO tool(tool_use_id, ts, sessione, turno, nome, file_path, cmd) VALUES(?,?,?,?,?,?,?)')
  const insCh = cx.prepare('INSERT OR REPLACE INTO chiamate VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  for (const line of righe) {
    let r: Record<string, any>
    try {
      r = JSON.parse(line)
    } catch {
      continue
    }
    if (!isObj(r)) continue
    const t = r['type']
    if ((t !== 'assistant' && t !== 'user') || !('timestamp' in r)) continue
    const ts = Date.parse(r['timestamp']) / 1000
    if (Number.isNaN(ts)) continue
    const m = isObj(r['message']) ? r['message'] : {}
    const content = m['content']
    const ses: string = r['sessionId'] || cartella
    if (t === 'user') {
      if (Array.isArray(content)) {
        for (const p of content) {
          if (isObj(p) && p['type'] === 'tool_result') upTool.run(contentSize(p['content']), +Boolean(p['is_error']), p['tool_use_id'] ?? null)
        }
      }
      const n = r['isMeta'] || r['isSidechain'] ? null : testoUtente(content)
      if (n !== null && r['uuid']) {
        insTurno.run(r['uuid'], ses, ts, n)
        turnoDi.set(ses, r['uuid'])
      }
      continue
    }
    if (Array.isArray(content)) {
      if (!turnoDi.has(ses)) turnoDi.set(ses, (lastTurno.get(ses) as { uuid: string } | undefined)?.uuid ?? null)
      for (const p of content) {
        if (!isObj(p) || p['type'] !== 'tool_use') continue
        const inp = isObj(p['input']) ? p['input'] : {}
        insTool.run(p['id'] ?? null, ts, ses, turnoDi.get(ses) ?? null, p['name'] || '?', inp['file_path'] ?? null,
          String(inp['command'] ?? '').slice(0, 300) || null)
      }
    }
    const u = m['usage']
    if (!u || m['model'] === '<synthetic>') continue
    const cc = isObj(u['cache_creation']) ? u['cache_creation'] : null
    const cw = int(u['cache_creation_input_tokens'])
    const c1h = cc ? int(cc['ephemeral_1h_input_tokens']) : 0
    // senza lo split, tutta la scrittura è al prezzo di 5 minuti
    let c5m = cc ? int(cc['ephemeral_5m_input_tokens']) : cw
    if (cc && c5m + c1h === 0) c5m = cw
    insCh.run(m['id'] || r['uuid'] || '', r['requestId'] || '', ts, ses, progetto(r['cwd'], cartella), r['gitBranch'] ?? null,
      m['model'] || '?', +Boolean(r['isSidechain']), r['agentId'] ?? null, r['attributionSkill'] ?? null,
      r['attributionMcpServer'] ?? null, int(u['input_tokens']), int(u['output_tokens']), c5m, c1h, int(u['cache_read_input_tokens']))
  }
}

function jsonl(root: string): string[] {
  try {
    return readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.jsonl')).map(f => join(root, f))
  } catch {
    return [] // cartella assente: Claude Code mai usato
  }
}

/** Legge solo ciò che è nuovo. Ritorna i file toccati. */
export function aggiorna(root = PROJECTS, db = DB): number {
  const cx = connect(db)
  try {
    const noti = new Map((rows(cx, 'SELECT path, size, mtime, offset FROM file') as [string, number, number, number][])
      .map(([p, s, mt, off]) => [p, { s, mt, off }]))
    const files: { p: string; size: number; off: number }[] = []
    for (const p of jsonl(root)) {
      let st
      try {
        st = statSync(p)
      } catch {
        continue
      }
      const k = noti.get(p)
      if (k && st.size === k.s && st.mtimeMs / 1000 === k.mt) continue
      files.push({ p, size: st.size, off: k && st.size >= k.off ? k.off : 0 })
    }
    const grandi = files.reduce((s, f) => s + f.size - f.off, 0) > 50e6
    const turnoDi = new Map<string, string | null>()
    const insFile = cx.prepare('INSERT OR REPLACE INTO file VALUES(?,?,?,?)')
    let toccati = 0
    for (const [i, { p, off }] of files.entries()) {
      if (grandi && i % 25 === 0) console.log(`Archivio: file ${i + 1}/${files.length}`)
      let buf: Buffer
      let st
      try {
        const fd = openSync(p, 'r')
        try {
          st = statSync(p)
          buf = Buffer.alloc(Math.max(0, st.size - off))
          readSync(fd, buf, 0, buf.length, off)
        } finally {
          closeSync(fd)
        }
      } catch {
        continue
      }
      const fine = buf.lastIndexOf(0x0a) + 1 // una riga incompleta in coda si rilegge alla prossima
      const cartella = relative(root, p).split(sep)[0]!
      cx.exec('BEGIN')
      try {
        leggi(cx, buf.subarray(0, fine).toString('utf8').split('\n'), cartella, turnoDi)
        insFile.run(p, st.size, st.mtimeMs / 1000, off + fine)
        cx.exec('COMMIT')
      } catch (e) {
        cx.exec('ROLLBACK')
        throw e
      }
      toccati++
    }
    return toccati
  } finally {
    cx.close()
  }
}

/** Tutte le risposte archiviate nel formato di tokens: [ts, [input, output, cache_scritta, cache_letta]]. */
export function entries(db = DB): Entry[] {
  const cx = connect(db)
  try {
    return rows(cx, 'SELECT ts, input, output, cw_5m, cw_1h, cache_letta FROM chiamate')
      .map(([ts, i, o, a, b, c]) => [ts, [i, o, a + b, c]] as Entry)
  } finally {
    cx.close()
  }
}
