#!/usr/bin/env node
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// engine/util.ts
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
function isoLocal(d) {
  const off = -d.getTimezoneOffset();
  const a = Math.abs(off);
  return `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${off < 0 ? "-" : "+"}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
function loadJson(path, def) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return def;
  }
}
function writeAtomic(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, path);
}
var DATA, pad, dateKey, round;
var init_util = __esm({
  "engine/util.ts"() {
    "use strict";
    DATA = process.env["AVANZO_DATA"] || join(homedir(), ".avanzo");
    pad = (n) => String(n).padStart(2, "0");
    dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    round = (x, n = 0) => {
      const y = x * 10 ** n, f = Math.floor(y), d = y - f;
      return (d > 0.5 || d === 0.5 && f % 2 !== 0 ? f + 1 : f) / 10 ** n;
    };
  }
});

// engine/archivio.ts
import { closeSync, mkdirSync as mkdirSync2, openSync, readSync, readdirSync, statSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { dirname as dirname2, join as join2, relative, sep } from "node:path";
function connect(db = DB) {
  mkdirSync2(dirname2(db), { recursive: true });
  const c = new DatabaseSync(db, { timeout: 3e4 });
  c.exec("PRAGMA journal_mode=WAL");
  c.exec(SCHEMA);
  return c;
}
function rows(cx, sql, ...params) {
  const st = cx.prepare(sql);
  st.setReturnArrays(true);
  return st.all(...params);
}
function contentSize(content) {
  if (typeof content === "string") return content.length;
  if (Array.isArray(content)) return content.reduce((s, p2) => s + (isObj(p2) ? String(p2["text"] ?? "").length + (p2["type"] === "image" ? 5e3 : 0) : 0), 0);
  return 0;
}
function testoUtente(content) {
  if (typeof content === "string") return content.length;
  if (Array.isArray(content) && !content.some((p2) => isObj(p2) && p2["type"] === "tool_result")) {
    const t = content.filter((p2) => isObj(p2) && p2["type"] === "text").map((p2) => String(p2["text"] ?? ""));
    return t.length ? t.reduce((s, x) => s + x.length, 0) : null;
  }
  return null;
}
function leggi(cx, righe, cartella, turnoDi) {
  const upTool = cx.prepare("UPDATE tool SET chars=?, errore=? WHERE tool_use_id=?");
  const insTurno = cx.prepare("INSERT OR IGNORE INTO turni VALUES(?,?,?,?)");
  const lastTurno = cx.prepare("SELECT uuid FROM turni WHERE sessione=? ORDER BY ts DESC LIMIT 1");
  const insTool = cx.prepare("INSERT OR IGNORE INTO tool(tool_use_id, ts, sessione, turno, nome, file_path, cmd) VALUES(?,?,?,?,?,?,?)");
  const insCh = cx.prepare("INSERT OR REPLACE INTO chiamate VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
  for (const line of righe) {
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isObj(r)) continue;
    const t = r["type"];
    if (t !== "assistant" && t !== "user" || !("timestamp" in r)) continue;
    const ts = Date.parse(r["timestamp"]) / 1e3;
    if (Number.isNaN(ts)) continue;
    const m = isObj(r["message"]) ? r["message"] : {};
    const content = m["content"];
    const ses = r["sessionId"] || cartella;
    if (t === "user") {
      if (Array.isArray(content)) {
        for (const p2 of content) {
          if (isObj(p2) && p2["type"] === "tool_result") upTool.run(contentSize(p2["content"]), +Boolean(p2["is_error"]), p2["tool_use_id"] ?? null);
        }
      }
      const n = r["isMeta"] || r["isSidechain"] ? null : testoUtente(content);
      if (n !== null && r["uuid"]) {
        insTurno.run(r["uuid"], ses, ts, n);
        turnoDi.set(ses, r["uuid"]);
      }
      continue;
    }
    if (Array.isArray(content)) {
      if (!turnoDi.has(ses)) turnoDi.set(ses, lastTurno.get(ses)?.uuid ?? null);
      for (const p2 of content) {
        if (!isObj(p2) || p2["type"] !== "tool_use") continue;
        const inp = isObj(p2["input"]) ? p2["input"] : {};
        insTool.run(
          p2["id"] ?? null,
          ts,
          ses,
          turnoDi.get(ses) ?? null,
          p2["name"] || "?",
          inp["file_path"] ?? null,
          String(inp["command"] ?? "").slice(0, 300) || null
        );
      }
    }
    const u = m["usage"];
    if (!u || m["model"] === "<synthetic>") continue;
    const cc = isObj(u["cache_creation"]) ? u["cache_creation"] : null;
    const cw = int(u["cache_creation_input_tokens"]);
    const c1h = cc ? int(cc["ephemeral_1h_input_tokens"]) : 0;
    let c5m = cc ? int(cc["ephemeral_5m_input_tokens"]) : cw;
    if (cc && c5m + c1h === 0) c5m = cw;
    insCh.run(
      m["id"] || r["uuid"] || "",
      r["requestId"] || "",
      ts,
      ses,
      progetto(r["cwd"], cartella),
      r["gitBranch"] ?? null,
      m["model"] || "?",
      +Boolean(r["isSidechain"]),
      r["agentId"] ?? null,
      r["attributionSkill"] ?? null,
      r["attributionMcpServer"] ?? null,
      int(u["input_tokens"]),
      int(u["output_tokens"]),
      c5m,
      c1h,
      int(u["cache_read_input_tokens"])
    );
  }
}
function jsonl(root) {
  try {
    return readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".jsonl")).map((f) => join2(root, f));
  } catch {
    return [];
  }
}
function aggiorna(root = PROJECTS, db = DB) {
  const cx = connect(db);
  try {
    const noti = new Map(rows(cx, "SELECT path, size, mtime, offset FROM file").map(([p2, s, mt, off]) => [p2, { s, mt, off }]));
    const files = [];
    for (const p2 of jsonl(root)) {
      let st;
      try {
        st = statSync(p2);
      } catch {
        continue;
      }
      const k = noti.get(p2);
      if (k && st.size === k.s && st.mtimeMs / 1e3 === k.mt) continue;
      files.push({ p: p2, size: st.size, off: k && st.size >= k.off ? k.off : 0 });
    }
    const grandi = files.reduce((s, f) => s + f.size - f.off, 0) > 5e7;
    const turnoDi = /* @__PURE__ */ new Map();
    const insFile = cx.prepare("INSERT OR REPLACE INTO file VALUES(?,?,?,?)");
    let toccati = 0;
    for (const [i, { p: p2, off }] of files.entries()) {
      if (grandi && i % 25 === 0) console.log(`Archivio: file ${i + 1}/${files.length}`);
      let buf;
      let st;
      try {
        const fd = openSync(p2, "r");
        try {
          st = statSync(p2);
          buf = Buffer.alloc(Math.max(0, st.size - off));
          readSync(fd, buf, 0, buf.length, off);
        } finally {
          closeSync(fd);
        }
      } catch {
        continue;
      }
      const fine2 = buf.lastIndexOf(10) + 1;
      const cartella = relative(root, p2).split(sep)[0];
      cx.exec("BEGIN");
      try {
        leggi(cx, buf.subarray(0, fine2).toString("utf8").split("\n"), cartella, turnoDi);
        insFile.run(p2, st.size, st.mtimeMs / 1e3, off + fine2);
        cx.exec("COMMIT");
      } catch (e) {
        cx.exec("ROLLBACK");
        throw e;
      }
      toccati++;
    }
    return toccati;
  } finally {
    cx.close();
  }
}
function entries(db = DB) {
  const cx = connect(db);
  try {
    return rows(cx, "SELECT ts, input, output, cw_5m, cw_1h, cache_letta FROM chiamate").map(([ts, i, o, a, b, c]) => [ts, [i, o, a + b, c]]);
  } finally {
    cx.close();
  }
}
var PROJECTS, DB, DatabaseSync, SCHEMA, int, isObj, progetto;
var init_archivio = __esm({
  "engine/archivio.ts"() {
    "use strict";
    init_util();
    PROJECTS = join2(homedir2(), ".claude", "projects");
    DB = join2(DATA, "archivio.db");
    ({ DatabaseSync } = process.getBuiltinModule("node:sqlite"));
    SCHEMA = `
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
`;
    int = (v) => Math.trunc(Number(v) || 0);
    isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
    progetto = (cwd, cartella) => (cwd ?? "").replaceAll("\\", "/").replace(/\/+$/, "").split("/").at(-1) || cartella;
  }
});

// engine/prezzi.ts
import { statSync as statSync2 } from "node:fs";
import { join as join3 } from "node:path";
function usaPrezzi(t = {}) {
  tab = { at: Date.now(), t: { ...INCORPORATA, ...t } };
}
async function scarica() {
  const r = await fetch(URL2, { signal: AbortSignal.timeout(5e3) });
  const tutto = await r.json();
  return Object.fromEntries(Object.entries(tutto).filter(([k, v]) => k.includes("claude") && v && typeof v === "object").map(([k, v]) => [k, Object.fromEntries(CAMPI.filter((c) => c in v).map((c) => [c, v[c]]))]));
}
async function caricaPrezzi() {
  if (Date.now() - tab.at < 36e5) return;
  let t = null;
  try {
    if (Date.now() - statSync2(CACHE).mtimeMs <= TTL) t = loadJson(CACHE, null);
  } catch {
  }
  if (!t) {
    try {
      t = await scarica();
      writeAtomic(CACHE, JSON.stringify(t));
    } catch {
      t = loadJson(CACHE, {});
    }
  }
  usaPrezzi(t);
}
function* chiavi(modello) {
  yield modello;
  const m = modello.replace(/^(?:[a-z]{2}\.|global\.)?(?:anthropic[./])?/, "");
  yield m;
  const s = m.replace(/(-\d{8}|@\d{8})(-v\d+:\d+)?$/, "");
  yield s;
  yield "anthropic/" + s;
}
function prezzo(modello) {
  for (const k of chiavi(modello)) if (Object.hasOwn(tab.t, k)) return tab.t[k];
  return null;
}
function costo(modello, input, output, cw5m, cw1h, letta) {
  const pr = prezzo(modello);
  if (!pr || pr.input_cost_per_token === void 0) return null;
  const i = pr.input_cost_per_token;
  return input * i + output * (pr.output_cost_per_token ?? 0) + cw5m * (pr.cache_creation_input_token_cost ?? i * 1.25) + cw1h * (pr.cache_creation_input_token_cost_above_1hr ?? i * 2) + letta * (pr.cache_read_input_token_cost ?? i * 0.1);
}
var URL2, CACHE, TTL, CAMPI, p, INCORPORATA, tab;
var init_prezzi = __esm({
  "engine/prezzi.ts"() {
    "use strict";
    init_util();
    URL2 = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json";
    CACHE = join3(DATA, "prezzi.json");
    TTL = 24 * 36e5;
    CAMPI = [
      "input_cost_per_token",
      "output_cost_per_token",
      "cache_creation_input_token_cost",
      "cache_read_input_token_cost",
      "cache_creation_input_token_cost_above_1hr"
    ];
    p = (...v) => Object.fromEntries(CAMPI.map((c, i) => [c, v[i] / 1e6]));
    INCORPORATA = {
      "claude-opus-5-5": p(4, 20, 5, 0.2, 8),
      "claude-sonnet-5-5": p(2, 10, 2.5, 0.1, 4),
      "claude-sonnet-5": p(2, 10, 2.5, 0.2, 4),
      "claude-sonnet-4-5": p(3, 15, 3.75, 0.3, 6),
      "claude-haiku-5-5": p(0.1, 0.5, 0.125, 0.01, 0.2)
    };
    tab = { at: 0, t: INCORPORATA };
  }
});

// engine/analisi.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { homedir as homedir3 } from "node:os";
import { basename, join as join4 } from "node:path";
function somma(r, modello, n, i, o, c5, c1, letta) {
  r.chiamate += n;
  r.input += i;
  r.output += o;
  r.cache_scritta += c5 + c1;
  r.cache_letta += letta;
  const c = costo(modello, i, o, c5, c1, letta);
  if (c === null) r.senza_prezzo += n;
  else r.costo += c;
}
function fine(r) {
  r.totale = r.input + r.output + r.cache_scritta + r.cache_letta;
  r.costo = round(r.costo, 4);
  return r;
}
function gruppo(cx, chiave, da, a, dove = "") {
  const out = /* @__PURE__ */ new Map();
  for (const [k, m, ...v] of rows(
    cx,
    `SELECT ${chiave}, modello, count(*), sum(input), sum(output), sum(cw_5m), sum(cw_1h), sum(cache_letta) FROM chiamate WHERE ts >= ? AND ts < ? ${dove} GROUP BY 1, 2`,
    da,
    a
  )) {
    if (!out.has(k)) out.set(k, riga(k));
    somma(out.get(k), m, ...v);
  }
  return [...out.values()].map(fine).sort((x, y) => y.costo - x.costo || y.totale - x.totale);
}
function riepilogo(cx, da, a) {
  const t = riga("tot");
  for (const r of perModello(cx, da, a)) {
    for (const k of ["chiamate", "input", "output", "cache_scritta", "cache_letta", "costo", "senza_prezzo"]) t[k] += r[k];
  }
  t["sessioni"] = rows(cx, "SELECT count(DISTINCT sessione) FROM chiamate WHERE ts >= ? AND ts < ?", da, a)[0][0];
  t["giorni"] = rows(cx, "SELECT count(DISTINCT strftime('%Y-%m-%d', ts, 'unixepoch', 'localtime')) FROM chiamate WHERE ts >= ? AND ts < ?", da, a)[0][0];
  t["riletture"] = t.cache_scritta ? round(t.cache_letta / t.cache_scritta, 1) : 0;
  t["contesto_medio"] = t.chiamate ? round((t.input + t.cache_scritta + t.cache_letta) / t.chiamate) : 0;
  return fine(t);
}
function sessioni(cx, da, a, limite = 200) {
  const out = /* @__PURE__ */ new Map();
  for (const [sid, m, ts0, ts1, side, ctx, prog, br, ...v] of rows(
    cx,
    `SELECT sessione, modello, min(ts), max(ts), sum(sidechain), max(${CTX}), max(progetto), max(branch), count(*), sum(input), sum(output), sum(cw_5m), sum(cw_1h), sum(cache_letta) FROM chiamate WHERE ts >= ? AND ts < ? GROUP BY 1, 2`,
    da,
    a
  )) {
    let r = out.get(sid);
    if (!r) out.set(sid, r = { ...riga(sid), inizio: ts0, fine: ts1, sidechain: 0, contesto_max: 0, progetto: prog, branch: br });
    r["inizio"] = Math.min(r["inizio"], ts0);
    r["fine"] = Math.max(r["fine"], ts1);
    r["sidechain"] += side;
    r["contesto_max"] = Math.max(r["contesto_max"], ctx);
    somma(r, m, ...v);
  }
  const lista = [...out.values()].map(fine).sort((x, y) => y.costo - x.costo || y.totale - x.totale).slice(0, limite);
  for (const r of lista) {
    r["durata_min"] = round((r["fine"] - r["inizio"]) / 60);
    r["quota_subagent"] = r.chiamate ? round(r["sidechain"] / r.chiamate, 2) : 0;
  }
  return lista;
}
function sessione(cx, sid) {
  return {
    curva: rows(cx, `SELECT ts, ${CTX}, cw_5m + cw_1h FROM chiamate WHERE sessione = ? AND sidechain = 0 ORDER BY ts`, sid),
    tool: rows(cx, "SELECT nome, count(*), sum(chars), sum(errore) FROM tool WHERE sessione = ? GROUP BY 1 ORDER BY 3 DESC LIMIT 12", sid).map(([k, chiamate, ch, errori]) => ({ k, chiamate, token: round(ch / 4), errori })),
    turni: rows(cx, "SELECT count(*) FROM turni WHERE sessione = ?", sid)[0][0]
  };
}
function tool(cx, da, a) {
  return rows(
    cx,
    "SELECT nome, count(*), sum(chars), sum(errore), sum(chars > ?) FROM tool WHERE ts >= ? AND ts < ? GROUP BY 1 ORDER BY 3 DESC",
    GRANDE * 4,
    da,
    a
  ).map(([k, c, ch, errori, grossi]) => ({ k, chiamate: c, token: round(ch / 4), medi: round(ch / 4 / c), errori, grossi }));
}
function classifica(tools) {
  const nomi = new Set(tools.map((t) => t[0]));
  if (!tools.length) return ["Conversazione", false];
  if (nomi.has("Task") || nomi.has("Agent")) return ["Delegazione", false];
  if ([...nomi].some((n) => EDIT.has(n))) {
    let fallito = false;
    for (const [n, err] of tools) {
      if (EDIT.has(n) && fallito) return ["Debug", true];
      fallito = fallito || Boolean(err);
    }
    return ["Codifica", false];
  }
  if ([...nomi].some((n) => PIANO.has(n))) return ["Pianificazione", false];
  if (tools.some(([n, , c]) => SHELL.has(n) && c && TEST.test(c))) return ["Test", false];
  if ([...nomi].every((n) => ESPLORA.has(n))) return ["Esplorazione", false];
  return ["Shell e altro", false];
}
function ultimoFino(v, x) {
  let lo = 0, hi = v.length;
  while (lo < hi) {
    const mid = lo + hi >> 1;
    if (v[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}
function attivita(cx, da, a) {
  const turni = new Map(rows(cx, "SELECT uuid, sessione, ts FROM turni WHERE ts >= ? AND ts < ?", da, a).map(([u, s, ts]) => [u, [s, ts]]));
  const perTurno = new Map([...turni.keys()].map((u) => [u, []]));
  for (const [t, n, err, cmd2] of rows(cx, "SELECT turno, nome, errore, cmd FROM tool WHERE ts >= ? AND ts < ? ORDER BY ts", da, a)) {
    perTurno.get(t)?.push([n, err, cmd2]);
  }
  const cat = new Map([...perTurno].map(([u, t]) => [u, classifica(t)]));
  const inizi = /* @__PURE__ */ new Map();
  for (const [u, [s, ts]] of [...turni].sort((x, y) => x[1][1] - y[1][1])) inizi.set(s, [...inizi.get(s) ?? [], [ts, u]]);
  const righe = Object.fromEntries(ATTIVITA.map((k) => [k, { ...riga(k), turni: 0 }]));
  for (const [c] of cat.values()) righe[c].turni++;
  for (const [s, ts, m, n, ...v] of rows(
    cx,
    "SELECT sessione, ts, modello, 1, input, output, cw_5m, cw_1h, cache_letta FROM chiamate WHERE ts >= ? AND ts < ?",
    da,
    a
  )) {
    const lista = inizi.get(s);
    const i = lista ? ultimoFino(lista.map((x) => x[0]), ts) : -1;
    if (i >= 0) somma(righe[cat.get(lista[i][1])[0]], m, n, ...v);
  }
  const modifiche = [...cat.values()].filter(([c]) => c === "Codifica" || c === "Debug").map(([, r]) => r);
  return {
    categorie: ATTIVITA.map((k) => fine(righe[k])),
    turni_modifica: modifiche.length,
    one_shot: modifiche.length ? round(1 - modifiche.filter(Boolean).length / modifiche.length, 3) : null
  };
}
function mcpConfigurati() {
  try {
    return Object.keys(JSON.parse(readFileSync2(join4(homedir3(), ".claude.json"), "utf8")).mcpServers ?? {}).sort();
  } catch {
    return [];
  }
}
function ottimizza(cx, da, a, mcpCfg = mcpConfigurati()) {
  const out = [];
  const rile = rows(
    cx,
    "SELECT file_path, count(*) n, sum(chars) FROM tool WHERE nome = 'Read' AND file_path IS NOT NULL AND ts >= ? AND ts < ? GROUP BY sessione, file_path HAVING n >= 3",
    da,
    a
  );
  if (rile.length) {
    const voci = rile.map(([f, n, ch]) => [round(ch / 4 * (n - 1) / n), basename(String(f).replaceAll("\\", "/")), n]).sort((x, y) => y[0] - x[0] || (x[1] < y[1] ? 1 : -1));
    out.push({
      id: "riletture",
      p: { n: rile.length },
      token: voci.reduce((s, v) => s + v[0], 0),
      costo: null,
      voci: voci.slice(0, 8).map(([t, k, n]) => ({ k, n, v: t }))
    });
  }
  const grossi = rows(
    cx,
    "SELECT nome, count(*), sum(chars / 4 - ?) FROM tool WHERE chars > ? AND ts >= ? AND ts < ? GROUP BY 1 ORDER BY 3 DESC",
    GRANDE,
    GRANDE * 4,
    da,
    a
  );
  if (grossi.length) {
    out.push({
      id: "grossi",
      p: { n: grossi.reduce((s, g) => s + g[1], 0), k: Math.floor(GRANDE / 1e3) },
      token: grossi.reduce((s, g) => s + g[2], 0),
      costo: null,
      voci: grossi.slice(0, 8).map(([k, n, v]) => ({ k, n, v }))
    });
  }
  const alto = riga("alto");
  for (const [m, ...v] of rows(
    cx,
    `SELECT modello, count(*), sum(input), sum(output), sum(cw_5m), sum(cw_1h), sum(cache_letta) FROM chiamate WHERE sidechain = 0 AND ${CTX} > ? AND ts >= ? AND ts < ? GROUP BY 1`,
    CONTESTO_ALTO,
    da,
    a
  )) {
    somma(alto, m, ...v);
  }
  if (alto.chiamate) {
    const sess = rows(cx, `SELECT count(DISTINCT sessione) FROM chiamate WHERE sidechain = 0 AND ${CTX} > ? AND ts >= ? AND ts < ?`, CONTESTO_ALTO, da, a)[0][0];
    out.push({ id: "contesto", p: { calls: alto.chiamate, n: sess, k: Math.floor(CONTESTO_ALTO / 1e3) }, token: null, costo: round(alto.costo, 2), voci: [] });
  }
  let oraCosto = 0, oraTok = 0;
  for (const [m, , c1] of rows(cx, "SELECT modello, sum(cw_5m), sum(cw_1h) FROM chiamate WHERE ts >= ? AND ts < ? GROUP BY 1", da, a)) {
    const p2 = prezzo(m);
    const w = p2?.cache_creation_input_token_cost, h = p2?.cache_creation_input_token_cost_above_1hr;
    if (p2 && c1 && w !== void 0 && h !== void 0) {
      oraCosto += c1 * (h - w);
      oraTok += c1;
    }
  }
  if (oraCosto > 0) out.push({ id: "cache1h", p: { n: oraTok }, token: null, costo: round(oraCosto, 2), voci: [] });
  const usati = /* @__PURE__ */ new Set();
  for (const [n] of rows(cx, "SELECT DISTINCT nome FROM tool WHERE nome LIKE 'mcp__%' AND ts >= ? AND ts < ?", da, a)) {
    const parti = String(n).split("__");
    if (parti.length >= 3) usati.add(parti[1]);
  }
  for (const [m] of rows(cx, "SELECT DISTINCT mcp FROM chiamate WHERE mcp IS NOT NULL AND ts >= ? AND ts < ?", da, a)) usati.add(m);
  const mai = mcpCfg.filter((s) => !usati.has(s));
  if (mai.length) out.push({ id: "mcp", p: { list: mai.join(", ") }, token: null, costo: null, voci: mai.map((k) => ({ k, v: null })) });
  return out;
}
var CTX, EDIT, PIANO, ESPLORA, SHELL, TEST, ATTIVITA, GRANDE, CONTESTO_ALTO, riga, perModello, perProgetto, perBranch, perSkill, perMcp, perGiorno;
var init_analisi = __esm({
  "engine/analisi.ts"() {
    "use strict";
    init_archivio();
    init_prezzi();
    init_util();
    CTX = "input + cw_5m + cw_1h + cache_letta";
    EDIT = /* @__PURE__ */ new Set(["Edit", "Write", "NotebookEdit", "MultiEdit"]);
    PIANO = /* @__PURE__ */ new Set(["ExitPlanMode", "TodoWrite", "TaskCreate", "TaskUpdate", "mcp__ccd_turn__update_plan"]);
    ESPLORA = /* @__PURE__ */ new Set(["Read", "Grep", "Glob", "LS", "WebFetch", "WebSearch"]);
    SHELL = /* @__PURE__ */ new Set(["Bash", "PowerShell"]);
    TEST = /\b(pytest|unittest|jest|vitest|(npm|yarn|pnpm)( run)? test|go test|cargo test|dotnet test|mvn test)\b/;
    ATTIVITA = ["Codifica", "Debug", "Test", "Esplorazione", "Pianificazione", "Delegazione", "Shell e altro", "Conversazione"];
    GRANDE = 1e4;
    CONTESTO_ALTO = 15e4;
    riga = (k) => ({ k, chiamate: 0, input: 0, output: 0, cache_scritta: 0, cache_letta: 0, costo: 0, senza_prezzo: 0 });
    perModello = (cx, da, a) => gruppo(cx, "modello", da, a);
    perProgetto = (cx, da, a) => gruppo(cx, "progetto", da, a);
    perBranch = (cx, da, a) => gruppo(cx, "COALESCE(branch, '?')", da, a);
    perSkill = (cx, da, a) => gruppo(cx, "skill", da, a, "AND skill IS NOT NULL");
    perMcp = (cx, da, a) => gruppo(cx, "mcp", da, a, "AND mcp IS NOT NULL");
    perGiorno = (cx, da, a) => gruppo(cx, "strftime('%Y-%m-%d', ts, 'unixepoch', 'localtime')", da, a).sort((x, y) => x.k < y.k ? -1 : 1);
  }
});

// engine/plan.ts
function hm(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) throw new Error(`orario non valido: ${s}`);
  return Number(m[1]) * 60 + Number(m[2]);
}
function nextWork(fasce, t) {
  for (const [fs, fe] of fasce) if (t < fe) return Math.max(t, fs);
  return null;
}
function simulate(fasce, ping) {
  const out = [];
  for (let t = ping; t !== null; t = nextWork(fasce, t + WINDOW)) {
    const work = overlap(fasce, t, t + WINDOW);
    if (work) out.push({ inizio: fmt(t), fine: fmt(t + WINDOW), lavoro_min: work });
  }
  return out;
}
function bestPing(cfg) {
  const fasce = fasceMin(cfg);
  const first = fasce[0][0];
  let best = null;
  for (let ping = Math.min(hm(cfg.ping_da), first); ping <= first; ping += 15) {
    const wins = simulate(fasce, ping);
    const score = [wins.length, Math.min(...wins.map((w) => w.lavoro_min)), ping];
    if (!best || better(score, best.score)) best = { score, ping, wins };
  }
  return { ping: fmt(best.ping), finestre: best.wins, finestre_senza_ping: simulate(fasce, first).length };
}
function* workSegments(cfg, a, b) {
  const fasce = fasceMin(cfg);
  for (let day = new Date(a.getFullYear(), a.getMonth(), a.getDate()); day < b; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
    if (!cfg.giorni.includes((day.getDay() + 6) % 7)) continue;
    for (const [fs, fe] of fasce) {
      const s = new Date(Math.max(+a, +at(day, fs)));
      const e = new Date(Math.min(+b, +at(day, fe)));
      if (s < e) yield [s, e];
    }
  }
}
function workMinutes(cfg, a, b) {
  let m = 0;
  for (const [s, e] of workSegments(cfg, a, b)) m += (+e - +s) / MIN;
  return m;
}
function afterWorkMinutes(cfg, a, b, minutes) {
  for (const [s, e] of workSegments(cfg, a, b)) {
    const seg = (+e - +s) / MIN;
    if (minutes <= seg) return new Date(+s + minutes * MIN);
    minutes -= seg;
  }
  return null;
}
function forecast(cfg, pct, resetsAt, now) {
  const start = new Date(+resetsAt - WEEK);
  const done = workMinutes(cfg, start, now);
  const left = workMinutes(cfg, now, resetsAt);
  const rate = done > 0 ? pct / done : 0;
  const budget = left > 0 ? (100 - pct) / left : 0;
  const giorni = [];
  const curva = [[isoLocal(now), pct, pct]];
  let cum = pct, bud = pct;
  for (const [s, e] of workSegments(cfg, now, resetsAt)) {
    const mins = (+e - +s) / MIN;
    curva.push([isoLocal(s), round(cum, 1), round(bud, 1)]);
    cum += rate * mins;
    bud += budget * mins;
    curva.push([isoLocal(e), round(cum, 1), round(bud, 1)]);
    const key = dateKey(s);
    const last = giorni.at(-1);
    if (last && last.data === key) last.fine_giornata = round(cum, 1);
    else giorni.push({ data: key, fine_giornata: round(cum, 1) });
  }
  const hit = rate > 0 && pct < 100 ? afterWorkMinutes(cfg, now, resetsAt, (100 - pct) / rate) : null;
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59);
  return {
    pct: round(pct, 1),
    reset: isoLocal(resetsAt),
    ore_lavoro_fatte: round(done / 60, 1),
    ore_lavoro_rimaste: round(left / 60, 1),
    ritmo_ora: round(rate * 60, 2),
    // % per ora di lavoro, finora
    budget_ora: round(budget * 60, 2),
    // % per ora per arrivare a 100 giusto al reset
    a_fine_oggi_max: round(Math.min(100, pct + budget * workMinutes(cfg, now, todayEnd)), 1),
    previsto_al_reset: round(pct + rate * left, 1),
    esaurito_il: hit ? isoLocal(hit) : null,
    giorni,
    curva
    // [t, proiezione al ritmo attuale, budget per arrivare a 100 al reset]
  };
}
function rateToday(cfg, storico, pct, resetsAt, now) {
  for (const s of storico) {
    const t = new Date(s.t);
    const sameWeek = Math.abs(+new Date(s.resetsAt) - +resetsAt) < 36e5;
    if (s.kind === "seven_day" && sameWeek && dateKey(t) === dateKey(now)) {
      const mins = workMinutes(cfg, t, now);
      return mins >= 15 ? round((pct - s.pct) / mins * 60, 2) : null;
    }
  }
  return null;
}
function forecast5h(cfg, pct, resetsAt, now) {
  const start = new Date(+resetsAt - WINDOW * MIN);
  const done = workMinutes(cfg, start, now) || (+now - +start) / MIN;
  const rate = done > 0 ? pct / done : 0;
  const hit = rate > 0 && pct < 100 ? afterWorkMinutes(cfg, now, resetsAt, (100 - pct) / rate) : null;
  const curva = [[isoLocal(now), pct]];
  let cum = pct;
  for (const [s, e] of workSegments(cfg, now, resetsAt)) {
    curva.push([isoLocal(s), round(cum, 1)]);
    cum += rate * (+e - +s) / MIN;
    curva.push([isoLocal(e), round(cum, 1)]);
  }
  return {
    pct: round(pct, 1),
    reset: isoLocal(resetsAt),
    esaurito_il: hit ? isoLocal(hit) : null,
    al_reset: round(pct + rate * workMinutes(cfg, now, resetsAt), 1),
    curva
    // [t, proiezione]: sale solo dentro le fasce di lavoro
  };
}
function burnSeries(storico, resetsAt, now, window = 60, gapH = 6) {
  const samples = storico.filter((s) => s.kind === "seven_day" && Math.abs(+new Date(s.resetsAt) - +resetsAt) < 36e5).map((s) => [+new Date(s.t), s.pct]);
  if (!samples.length) return [];
  const inc = [];
  for (let i = 1; i < samples.length; i++) {
    const [t0, p0] = samples[i - 1], [t, p2] = samples[i];
    if (p2 > p0 && t - t0 < gapH * 36e5) inc.push([t, p2 - p0]);
  }
  const w = window * MIN, first = samples[0][0], n = +now;
  const quiet = (g) => !samples.some(([t]) => g - t >= 0 && g - t < 15 * MIN);
  const times = new Set(samples.map(([t]) => t));
  for (let k = 0; k <= Math.floor((n - first) / (10 * MIN)); k++) if (quiet(first + k * 10 * MIN)) times.add(first + k * 10 * MIN);
  if (quiet(n)) times.add(n);
  return [...times].sort((a, b) => a - b).filter((t) => t <= n).map((t) => [
    isoLocal(new Date(t)),
    round(inc.reduce((s, [ti, d]) => t - w < ti && ti <= t ? s + d : s, 0) * 60 / window, 2)
  ]);
}
function windowsToday(storico, now) {
  const out = [];
  for (const s of storico) {
    if (s.kind !== "five_hour" || dateKey(new Date(s.t)) !== dateKey(now)) continue;
    const start = +new Date(s.resetsAt) - WINDOW * MIN;
    if (!out.length || Math.abs(start - out.at(-1)) >= 36e5) out.push(start);
  }
  return out.map((t) => isoLocal(new Date(t)));
}
function dailyUsage(storico, kind = "seven_day") {
  const out = /* @__PURE__ */ new Map();
  let prev = null;
  for (const s of storico) {
    if (s.kind !== kind) continue;
    if (prev) {
      const same = Math.abs(+new Date(s.resetsAt) - +new Date(prev.resetsAt)) < 36e5;
      if (same && s.t.slice(0, 10) !== prev.t.slice(0, 10)) {
        prev = s;
        continue;
      }
      const d = same ? s.pct - prev.pct : s.pct;
      if (d > 0) out.set(s.t.slice(0, 10), (out.get(s.t.slice(0, 10)) ?? 0) + d);
    }
    prev = s;
  }
  return [...out].sort(([a], [b]) => a < b ? -1 : 1).map(([data, v]) => ({ data, punti: round(v, 1) }));
}
var WINDOW, MIN, WEEK, fmt, fasceMin, overlap, better, at;
var init_plan = __esm({
  "engine/plan.ts"() {
    "use strict";
    init_util();
    WINDOW = 5 * 60;
    MIN = 6e4;
    WEEK = 7 * 24 * 60 * MIN;
    fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    fasceMin = (cfg) => cfg.fasce.map(([a, b]) => [hm(a), hm(b)]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    overlap = (fasce, a, b) => fasce.reduce((s, [fs, fe]) => s + Math.max(0, Math.min(b, fe) - Math.max(a, fs)), 0);
    better = (a, b) => {
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
      return false;
    };
    at = (day, min) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, min);
  }
});

// engine/tokens.ts
import { readFileSync as readFileSync3, renameSync as renameSync2 } from "node:fs";
function entries2() {
  aggiorna();
  return entries();
}
function total(es, a, b = Infinity) {
  const s = [0, 0, 0, 0];
  for (const [ts, c] of es) if (a <= ts && ts < b) for (let i = 0; i < 4; i++) s[i] += c[i];
  return { input: s[0], output: s[1], cache_scritta: s[2], cache_letta: s[3], totale: s[0] + s[1] + s[2] + s[3] };
}
function daily(es) {
  const by = /* @__PURE__ */ new Map();
  for (const e of es) {
    const k = dateKey(new Date(e[0] * 1e3));
    by.set(k, [...by.get(k) ?? [], e]);
  }
  return Object.fromEntries([...by].map(([d, v]) => [d, total(v, 0)]));
}
function keep(path, days) {
  let saved = {};
  try {
    saved = JSON.parse(readFileSync3(path, "utf8"));
  } catch (e) {
    if (e.code === void 0) {
      renameSync2(path, path + ".corrotto");
    }
  }
  const merged = { ...saved };
  for (const [d, t] of Object.entries(days)) if (t.totale >= (merged[d]?.totale ?? -1)) merged[d] = t;
  if (JSON.stringify(merged) !== JSON.stringify(saved)) writeAtomic(path, JSON.stringify(merged, null, 1));
  return Object.entries(merged).sort(([a], [b]) => a < b ? -1 : 1).map(([data, t]) => ({ data, ...t }));
}
var init_tokens = __esm({
  "engine/tokens.ts"() {
    "use strict";
    init_archivio();
    init_util();
  }
});

// engine/server.ts
var server_exports = {};
__export(server_exports, {
  api: () => api,
  apiAnalisi: () => apiAnalisi,
  avvia: () => avvia,
  valid: () => valid
});
import { appendFileSync, mkdirSync as mkdirSync3, readFileSync as readFileSync4 } from "node:fs";
import { createServer } from "node:http";
import { join as join5 } from "node:path";
function loadStorico() {
  try {
    return readFileSync4(STORICO, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}
function record(limits, now) {
  const prev = new Map(loadStorico().map((s) => [s.kind, `${s.pct}|${s.resetsAt}`]));
  const rows2 = limits.map((l) => ({ t: now, kind: l.kind, pct: Number(l.percentUsed ?? 0), resetsAt: l.resetsAt })).filter((r) => prev.get(r.kind) !== `${r.pct}|${r.resetsAt}`);
  if (rows2.length) {
    mkdirSync3(DATA, { recursive: true });
    appendFileSync(STORICO, rows2.map((r) => JSON.stringify(r) + "\n").join(""), "utf8");
  }
}
function valid(cfg) {
  const giorni = [...new Set(cfg.giorni.map(Number))].filter((g) => Number.isInteger(g) && g >= 0 && g <= 6).sort((a, b) => a - b);
  const out = { giorni, fasce: cfg.fasce.map(([a, b]) => [a, b]), ping_da: cfg.ping_da ?? "05:00" };
  const fasce = fasceMin(out);
  hm(out.ping_da);
  const sovrapposte = fasce.some((f, i) => i < fasce.length - 1 && f[1] > fasce[i + 1][0]);
  if (!giorni.length || !fasce.length || sovrapposte || fasce.some(([a, b]) => a >= b)) throw new Error("config non valida");
  return out;
}
function api() {
  const cfg = loadJson(CONFIG, DEFAULT);
  const limits = loadJson(LAST, { rate_limits: [], ricevuto: null });
  const now = /* @__PURE__ */ new Date();
  const storico = loadStorico();
  const da = isoLocal(new Date(+now - 8 * 864e5));
  const es = entries2();
  const oggi = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1e3;
  const out = {
    config: cfg,
    piano: bestPing(cfg),
    ricevuto: limits.ricevuto,
    storico: storico.filter((s) => s.t >= da),
    // ponytail: confronto tra ISO, stesso fuso
    giornaliero: dailyUsage(storico).slice(-14),
    finestre_oggi: windowsToday(storico, now),
    token: { oggi: total(es, oggi), giornaliero: keep(TOKEN_GIORNI, daily(es)) }
  };
  for (const lim of limits.rate_limits) {
    const at2 = new Date(lim.resetsAt);
    const pct = Number(lim.percentUsed ?? 0);
    if (at2 <= now) continue;
    if (lim.kind === "seven_day") {
      out["settimana"] = { ...forecast(cfg, pct, at2, now), ritmo_oggi: rateToday(cfg, storico, pct, at2, now), consumo: burnSeries(storico, at2, now) };
      out["token"].settimana = total(es, (+at2 - 7 * 864e5) / 1e3);
    } else if (lim.kind === "five_hour") {
      out["sessione"] = forecast5h(cfg, pct, at2, now);
      out["token"].sessione = total(es, (+at2 - 5 * 36e5) / 1e3);
    }
  }
  return out;
}
function periodo(q) {
  const giorno = (k) => {
    const v = q.get(k);
    if (!v) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) throw new Error(`data non valida: ${v}`);
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const da = giorno("da"), a = giorno("a");
  return [da ? +da / 1e3 : 0, a ? +new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1) / 1e3 : Date.now() / 1e3 + 1];
}
async function apiAnalisi(q) {
  const vista = q.get("vista") ?? "";
  if (!["token", "sessioni", "tool", "ottimizza"].includes(vista)) throw new Error("vista sconosciuta");
  const [da, a] = periodo(q);
  await caricaPrezzi();
  aggiorna();
  const cx = connect();
  try {
    const elenco = rows(cx, "SELECT DISTINCT progetto FROM chiamate WHERE progetto IS NOT NULL ORDER BY 1").map((r) => r[0]);
    const prog = q.get("progetto");
    if (prog) {
      const lit = "'" + prog.replaceAll("'", "''") + "'";
      const dei = `sessione IN (SELECT sessione FROM main.chiamate WHERE progetto = ${lit})`;
      cx.exec(`CREATE TEMP VIEW chiamate AS SELECT * FROM main.chiamate WHERE progetto = ${lit}`);
      cx.exec(`CREATE TEMP VIEW tool AS SELECT * FROM main.tool WHERE ${dei}`);
      cx.exec(`CREATE TEMP VIEW turni AS SELECT * FROM main.turni WHERE ${dei}`);
    }
    const out = vistaDi(cx, vista, da, a, q);
    return q.get("sessione") ? out : { ...out, elenco_progetti: elenco };
  } finally {
    cx.close();
  }
}
function vistaDi(cx, vista, da, a, q) {
  const ses = q.get("sessione");
  if (ses) return sessione(cx, ses);
  if (vista === "token") {
    const prima = da ? [Math.max(0, da - (a - da)), da] : null;
    return {
      da,
      a,
      riepilogo: riepilogo(cx, da, a),
      precedente: prima ? riepilogo(cx, ...prima) : null,
      giorni: perGiorno(cx, da, a),
      modelli: perModello(cx, da, a),
      progetti: perProgetto(cx, da, a),
      branch: perBranch(cx, da, a),
      skill: perSkill(cx, da, a),
      mcp: perMcp(cx, da, a)
    };
  }
  if (vista === "sessioni") return { sessioni: sessioni(cx, da, a) };
  if (vista === "tool") return { tool: tool(cx, da, a), attivita: attivita(cx, da, a) };
  return { voci: ottimizza(cx, da, a) };
}
function send(res, code, body2 = "", ctype = "application/json") {
  res.writeHead(code, { "Content-Type": ctype, "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(body2) });
  res.end(body2);
}
function locale(req, res) {
  const ok = (h) => h === "127.0.0.1" || h === "localhost";
  const o = req.headers.origin;
  if (ok(hostOf(req.headers.host ?? "")) && (!o || ok(hostOf(o)))) return true;
  send(res, 403, '{"errore": "forbidden"}');
  return false;
}
async function body(req) {
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    if ((n += c.length) > 1e6) throw new Error("richiesta troppo grande");
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function handle(req, res) {
  if (!locale(req, res)) return;
  const url2 = new URL(req.url ?? "/", "http://127.0.0.1");
  if (req.method === "GET") {
    const f = FILES[url2.pathname];
    if (f) return send(res, 200, readFileSync4(join5(ROOT, f[0])), f[1]);
    if (url2.pathname === "/api") return send(res, 200, JSON.stringify(api()));
    if (url2.pathname === "/api/analisi") {
      try {
        return send(res, 200, JSON.stringify(await apiAnalisi(url2.searchParams)));
      } catch (e) {
        return send(res, 400, JSON.stringify({ errore: String(e.message) }));
      }
    }
    return send(res, 404);
  }
  if (req.method === "POST") {
    try {
      const ev = await body(req);
      if ((url2.pathname === "/event" || url2.pathname === "/") && ev.hook_event_name === "RateLimits") {
        const now = isoLocal(/* @__PURE__ */ new Date());
        writeAtomic(LAST, JSON.stringify({ rate_limits: ev.rate_limits, ricevuto: now }, null, 2));
        record(ev.rate_limits, now);
      } else if (url2.pathname === "/config") {
        writeAtomic(CONFIG, JSON.stringify(valid(ev), null, 2));
      } else {
        return send(res, 404);
      }
      return send(res, 204);
    } catch (e) {
      return send(res, 400, JSON.stringify({ errore: String(e.message) }));
    }
  }
  send(res, 404);
}
function avvia(port2) {
  return new Promise((resolve) => {
    const srv = createServer((req, res) => {
      handle(req, res).catch((e) => send(res, 500, JSON.stringify({ errore: String(e?.message ?? e) })));
    });
    srv.once("error", (e) => e.code === "EADDRINUSE" ? resolve(false) : (() => {
      throw e;
    })());
    srv.listen(port2, "127.0.0.1", () => resolve(true));
  });
}
var ROOT, CONFIG, LAST, STORICO, TOKEN_GIORNI, DEFAULT, HTML, JS, FILES, hostOf;
var init_server = __esm({
  "engine/server.ts"() {
    "use strict";
    init_analisi();
    init_archivio();
    init_plan();
    init_prezzi();
    init_tokens();
    init_util();
    ROOT = join5(import.meta.dirname, "..");
    CONFIG = join5(DATA, "config.json");
    LAST = join5(DATA, "limits.json");
    STORICO = join5(DATA, "storico.jsonl");
    TOKEN_GIORNI = join5(DATA, "token_giorni.json");
    DEFAULT = { giorni: [0, 1, 2, 3, 4], fasce: [["08:30", "13:00"], ["14:30", "17:30"]], ping_da: "05:00" };
    HTML = "text/html; charset=utf-8";
    JS = "text/javascript; charset=utf-8";
    FILES = {
      // elenco chiuso: niente percorsi arbitrari dal browser
      "/": ["src/index.html", HTML],
      "/impostazioni": ["src/impostazioni.html", HTML],
      "/analisi": ["src/analisi.html", HTML],
      "/app.js": ["src/app.js", JS],
      "/grafici.js": ["src/grafici.js", JS],
      "/shell.js": ["src/shell.js", JS],
      "/i18n.js": ["src/i18n.js", JS],
      "/analisi.js": ["src/analisi.js", JS],
      "/style.css": ["src/style.css", "text/css; charset=utf-8"],
      "/baloo2.ttf": ["brand/font/Baloo2-Bold.ttf", "font/ttf"],
      "/segno.svg": ["brand/logo/mono/avanzo-marchio-mono-neve.svg", "image/svg+xml"],
      "/favicon.svg": ["brand/icone/avanzo-favicon.svg", "image/svg+xml"],
      "/logo-orizzontale.svg": ["brand/logo/orizzontale/avanzo-orizzontale-piccolo-su-chiaro.svg", "image/svg+xml"],
      "/logo-orizzontale-negativo.svg": ["brand/logo/orizzontale/avanzo-orizzontale-piccolo-su-scuro.svg", "image/svg+xml"]
    };
    hostOf = (v) => {
      try {
        return new URL(v.includes("//") ? v : "//" + v, "http://x").hostname;
      } catch {
        return "";
      }
    };
  }
});

// engine/tui.ts
var tui_exports = {};
__export(tui_exports, {
  bar: () => bar,
  renderCosti: () => renderCosti,
  renderLimiti: () => renderLimiti,
  strip: () => strip,
  tui: () => tui
});
function bar(pct, w) {
  const n = Math.round(Math.min(100, Math.max(0, pct)) / 100 * w);
  return tone(pct)("\u2588".repeat(n)) + dim("\u2591".repeat(w - n));
}
function dur(ms, l) {
  const m = Math.max(0, Math.round(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60);
  return d ? `${d}${T[l].d} ${h}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
}
function renderLimiti(d, o) {
  const t = T[o.lang], w = Math.max(10, Math.min(40, o.width - 34));
  const out = [];
  if (!d["sessione"] && !d["settimana"]) out.push(yellow(t.nodata), "");
  const s = d["sessione"];
  if (s) {
    out.push(bold(t.sess));
    out.push(`  ${bar(s.pct, w)} ${bold(Math.round(s.pct) + "%")} ${t.usedAt}   ${dim(t.resetIn + " " + dur(+new Date(s.reset) - +o.now, o.lang))}`);
    out.push("  " + (s.esaurito_il ? red(`${t.runsOut} ${when(s.esaurito_il, o.lang)}`) : green(`${t.atReset}: ~${Math.round(s.al_reset)}% \u2014 ${t.inBudget}`)), "");
  }
  const k = d["settimana"];
  if (k) {
    out.push(bold(t.week));
    out.push(`  ${bar(k.pct, w)} ${bold(Math.round(k.pct) + "%")} ${t.usedAt}   ${dim(t.resetIn + " " + dur(+new Date(k.reset) - +o.now, o.lang))}`);
    out.push(`  ${t.pace} ${cyan(k.ritmo_ora)} / ${t.budget} ${cyan(k.budget_ora)} ${t.perH}` + (k.ritmo_oggi == null ? "" : dim(`   (${t.today}: ${k.ritmo_oggi})`)));
    out.push("  " + (k.esaurito_il ? red(`${t.runsOut} ${when(k.esaurito_il, o.lang)}`) : green(`${t.atReset}: ~${Math.round(k.previsto_al_reset)}% \u2014 ${t.inBudget}`)));
    out.push(dim(`  ${t.endToday}: ${Math.round(k.a_fine_oggi_max)}%`), "");
  }
  const p2 = d["piano"];
  if (p2) out.push(bold(t.plan), `  ${t.ping} ${cyan(p2.ping)}   ${t.windows}: ${p2.finestre.map((f) => `${f.inizio}\u2013${f.fine}`).join("  ")}`, "");
  const tk = d["token"];
  if (tk) {
    out.push(bold(t.token), "  " + [[t.today, tk.oggi], [t.session, tk.sessione], [t.weekT, tk.settimana]].filter(([, v]) => v).map(([n, v]) => `${n} ${cyan(fmtN(v.totale))}`).join("   "));
    const giorni = tk.giornaliero.slice(-7), max = Math.max(1, ...giorni.map((g) => g.totale));
    out.push("", bold(t.days));
    for (const g of giorni) out.push(`  ${dim(g.data.slice(5))} ${cyan("\u2588".repeat(Math.round(g.totale / max * w)))} ${fmtN(g.totale)}`);
  }
  return out;
}
function renderCosti(c, o) {
  const t = T[o.lang];
  if (!c) return [dim(t.loading)];
  const r = c.riepilogo;
  const out = [bold(t.costs), `  ${bold(usd(r.costo))}   ${r.chiamate} ${t.calls}   ${r.sessioni} ${t.sessions}` + (r.senza_prezzo ? dim(`   (${r.senza_prezzo} ${t.noPrice})`) : ""), ""];
  for (const [titolo, righe] of [[t.models, c.modelli], [t.projects, c.progetti]]) {
    out.push(bold(titolo));
    for (const x of righe) out.push(`  ${pad2(String(x.k).slice(0, Math.max(8, o.width - 30)), Math.max(8, o.width - 30))} ${pad2(cyan(usd(x.costo)), 10)} ${dim(fmtN(x.totale) + " tok")}`);
    out.push("");
  }
  return out;
}
async function caricaCosti() {
  await caricaPrezzi();
  aggiorna();
  const cx = connect();
  try {
    const a = Date.now() / 1e3 + 1, da = a - 30 * 86400;
    return { riepilogo: riepilogo(cx, da, a), modelli: perModello(cx, da, a).slice(0, 6), progetti: perProgetto(cx, da, a).slice(0, 8) };
  } finally {
    cx.close();
  }
}
async function tui(opts = {}) {
  const lang = langDelSistema();
  const w = () => process.stdout.columns || 80;
  if (opts.once || !process.stdin.isTTY || !process.stdout.isTTY) {
    const righe = opts.costs ? renderCosti(await caricaCosti(), { width: w(), lang }) : renderLimiti(api(), { width: w(), lang, now: /* @__PURE__ */ new Date() });
    console.log(righe.join("\n"));
    return;
  }
  let vista = opts.costs ? 2 : 1;
  let costi = null;
  let dati = {};
  let errore = "";
  const disegna = () => {
    const corpo = vista === 1 ? renderLimiti(dati, { width: w(), lang, now: /* @__PURE__ */ new Date() }) : renderCosti(costi, { width: w(), lang });
    const ric = dati["ricevuto"] ? `${T[lang].received} ${new Date(dati["ricevuto"]).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })}` : "";
    const righe = [bold(cyan("Avanzo")) + dim("  " + ric), "", ...corpo, "", errore ? red(errore) : dim(T[lang].keys)];
    process.stdout.write("\x1B[H\x1B[2J" + righe.join("\n"));
  };
  const aggiorna2 = async () => {
    try {
      dati = api();
      if (vista === 2) costi = await caricaCosti();
      errore = "";
    } catch (e) {
      errore = String(e.message);
    }
    disegna();
  };
  const esci = () => {
    clearInterval(timer);
    process.stdin.setRawMode(false);
    process.stdout.write("\x1B[?25h\x1B[?1049l");
    process.exit(0);
  };
  process.stdout.write("\x1B[?1049h\x1B[?25l");
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (k) => {
    if (k === "q" || k === "") esci();
    else if (k === "r") void aggiorna2();
    else if (k === "1" || k === "2") {
      vista = k === "1" ? 1 : 2;
      disegna();
      void aggiorna2();
    }
  });
  process.stdout.on("resize", disegna);
  const timer = setInterval(() => void aggiorna2(), 3e4);
  await aggiorna2();
  await new Promise(() => {
  });
}
var T, C, dim, bold, red, green, yellow, cyan, strip, tone, fmtN, usd, when, pad2, langDelSistema;
var init_tui = __esm({
  "engine/tui.ts"() {
    "use strict";
    init_analisi();
    init_archivio();
    init_prezzi();
    init_server();
    T = {
      it: {
        sess: "Sessione 5h",
        week: "Settimana",
        usedAt: "usato",
        resetIn: "si azzera tra",
        atReset: "al reset",
        runsOut: "finisci il",
        inBudget: "nel budget",
        pace: "ritmo",
        budget: "budget",
        perH: "% per ora di lavoro",
        today: "oggi",
        endToday: "a fine oggi al massimo",
        plan: "Piano",
        ping: "primo messaggio alle",
        windows: "finestre",
        token: "Token",
        session: "sessione",
        weekT: "settimana",
        days: "Ultimi giorni",
        nodata: "Nessun dato sui limiti. Usa Claude Code col plugin avanzo: i limiti arrivano dopo ogni turno.",
        keys: "1 limiti   2 costi   r aggiorna   q esci",
        costs: "Costi stimati, ultimi 30 giorni",
        models: "Modelli",
        projects: "Progetti",
        calls: "chiamate",
        sessions: "sessioni",
        noPrice: "senza prezzo",
        loading: "Carico\u2026",
        d: "g",
        received: "ricevuto"
      },
      en: {
        sess: "5h session",
        week: "Week",
        usedAt: "used",
        resetIn: "resets in",
        atReset: "at reset",
        runsOut: "runs out on",
        inBudget: "within budget",
        pace: "pace",
        budget: "budget",
        perH: "% per working hour",
        today: "today",
        endToday: "by end of today at most",
        plan: "Plan",
        ping: "first message at",
        windows: "windows",
        token: "Tokens",
        session: "session",
        weekT: "week",
        days: "Recent days",
        nodata: "No limit data yet. Use Claude Code with the avanzo plugin: limits arrive after every turn.",
        keys: "1 limits   2 costs   r refresh   q quit",
        costs: "Estimated cost, last 30 days",
        models: "Models",
        projects: "Projects",
        calls: "calls",
        sessions: "sessions",
        noPrice: "unpriced",
        loading: "Loading\u2026",
        d: "d",
        received: "received"
      }
    };
    C = (n) => (s) => `\x1B[${n}m${s}\x1B[0m`;
    dim = C(2);
    bold = C(1);
    red = C(31);
    green = C(32);
    yellow = C(33);
    cyan = C(36);
    strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
    tone = (p2) => p2 >= 90 ? red : p2 >= 70 ? yellow : green;
    fmtN = (n) => n >= 1e9 ? (n / 1e9).toFixed(1) + "G" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(Math.round(n));
    usd = (n) => "$" + n.toFixed(n >= 100 ? 0 : 2);
    when = (iso, l) => new Date(iso).toLocaleString(l, { weekday: "short", hour: "2-digit", minute: "2-digit" });
    pad2 = (s, w) => s + " ".repeat(Math.max(0, w - strip(s).length));
    langDelSistema = () => Intl.DateTimeFormat().resolvedOptions().locale.startsWith("it") ? "it" : "en";
  }
});

// engine/cli.ts
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
var emit = process.emitWarning;
process.emitWarning = ((w, ...a) => String(w).includes("SQLite") ? void 0 : emit.call(process, w, ...a));
var { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: "string", default: "8766" },
    "no-browser": { type: "boolean" },
    detach: { type: "boolean" },
    once: { type: "boolean" },
    costs: { type: "boolean" },
    help: { type: "boolean", short: "h" }
  }
});
var cmd = positionals[0] ?? "tui";
if (values.help || !["tui", "serve"].includes(cmd)) {
  console.log("avanzo [--once] [--costs]            terminale\navanzo serve [--port N] [--no-browser] [--detach]   dashboard web su 127.0.0.1");
  process.exit(values.help ? 0 : 1);
}
if (cmd === "tui") {
  await (await Promise.resolve().then(() => (init_tui(), tui_exports))).tui({ once: values.once, costs: values.costs });
  process.exit(0);
}
var port = Number(values.port);
var url = `http://127.0.0.1:${port}/`;
if (values.detach) {
  const args = [...process.execArgv, process.argv[1], ...process.argv.slice(2).filter((a) => a !== "--detach")];
  spawn(process.execPath, args, { detached: true, stdio: "ignore", windowsHide: true }).unref();
  process.exit(0);
}
function apri() {
  if (values["no-browser"]) return;
  const [c, ...args] = process.platform === "win32" ? ["cmd", "/c", "start", '""', url] : process.platform === "darwin" ? ["open", url] : ["xdg-open", url];
  spawn(c, args, { stdio: "ignore", detached: true }).on("error", () => {
  }).unref();
}
var nuovo = await (await Promise.resolve().then(() => (init_server(), server_exports))).avvia(port);
if (nuovo) console.log("Avanzo su", url);
apri();
if (!nuovo) process.exit(0);
