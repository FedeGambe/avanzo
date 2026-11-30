"""
Archivio incrementale delle trascrizioni di Claude Code (~/.claude/projects/**/*.jsonl) in SQLite.

Un solo parser per tutta l'app. Ogni file ricorda fin dove è stato letto: alle chiamate successive
si legge solo la coda. Le righe già archiviate restano anche quando Claude Code cancella il file.
Self-check: python src/archivio.py
"""

from __future__ import annotations

import json
import os
import shutil
import sqlite3
import threading
from contextlib import closing
from datetime import datetime
from pathlib import Path

PROJECTS = Path.home() / ".claude" / "projects"
# I dati stanno fuori dal repo: la cache del plugin viene sostituita a ogni aggiornamento.
DATA = Path(os.environ.get("AVANZO_DATA") or Path.home() / ".avanzo")
_vecchia = Path(__file__).resolve().parent.parent / "data"  # posizione fino alla 0.1
if not DATA.exists() and _vecchia.is_dir() and "AVANZO_DATA" not in os.environ:
    shutil.copytree(_vecchia, DATA)  # ponytail: copia una volta sola, la vecchia cartella resta come backup
DB = DATA / "archivio.db"
_lock = threading.Lock()

SCHEMA = """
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
"""


def connect(db: Path | None = None) -> sqlite3.Connection:
    p = db or DB
    p.parent.mkdir(exist_ok=True)
    c = sqlite3.connect(p, timeout=30)
    c.execute("PRAGMA journal_mode=WAL")
    c.executescript(SCHEMA)
    return c


def content_size(content) -> int:
    """Caratteri di un tool_result; le immagini non hanno testo, ne contano 5000 a stima."""
    if isinstance(content, str):
        return len(content)
    if isinstance(content, list):
        return sum(len(p.get("text") or "") + (5000 if p.get("type") == "image" else 0)
                   for p in content if isinstance(p, dict))
    return 0


def _ts(s: str) -> float:
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def _progetto(cwd: str | None, cartella: str) -> str:
    # ponytail: nome della cartella di lavoro; due cartelle omonime in posti diversi si fondono
    return (cwd or "").replace("\\", "/").rstrip("/").rsplit("/", 1)[-1] or cartella


def _testo_utente(content) -> int | None:
    """Lunghezza del prompt se è un vero messaggio dell'utente (non un tool_result), altrimenti None."""
    if isinstance(content, str):
        return len(content)
    if isinstance(content, list) and not any(isinstance(p, dict) and p.get("type") == "tool_result" for p in content):
        t = [p.get("text") or "" for p in content if isinstance(p, dict) and p.get("type") == "text"]
        return sum(map(len, t)) if t else None
    return None


def _leggi(cx: sqlite3.Connection, righe, cartella: str, turno_di: dict) -> None:
    for line in righe:
        try:
            r = json.loads(line)
        except ValueError:
            continue
        t = r.get("type")
        if t not in ("assistant", "user") or "timestamp" not in r:
            continue
        try:
            ts = _ts(r["timestamp"])
        except ValueError:
            continue
        m = r.get("message") or {}
        content = m.get("content")
        ses = r.get("sessionId") or cartella
        if t == "user":
            if isinstance(content, list):
                for p in content:
                    if isinstance(p, dict) and p.get("type") == "tool_result":
                        cx.execute("UPDATE tool SET chars=?, errore=? WHERE tool_use_id=?",
                                   (content_size(p.get("content")), int(bool(p.get("is_error"))), p.get("tool_use_id")))
            n = None if r.get("isMeta") or r.get("isSidechain") else _testo_utente(content)
            if n is not None and r.get("uuid"):
                cx.execute("INSERT OR IGNORE INTO turni VALUES(?,?,?,?)", (r["uuid"], ses, ts, n))
                turno_di[ses] = r["uuid"]
            continue
        if isinstance(content, list):
            if ses not in turno_di:
                row = cx.execute("SELECT uuid FROM turni WHERE sessione=? ORDER BY ts DESC LIMIT 1", (ses,)).fetchone()
                turno_di[ses] = row[0] if row else None
            for p in content:
                if isinstance(p, dict) and p.get("type") == "tool_use":
                    inp = p.get("input") if isinstance(p.get("input"), dict) else {}
                    cx.execute("INSERT OR IGNORE INTO tool(tool_use_id, ts, sessione, turno, nome, file_path, cmd) VALUES(?,?,?,?,?,?,?)",
                               (p.get("id"), ts, ses, turno_di[ses], p.get("name") or "?", inp.get("file_path"),
                                str(inp.get("command") or "")[:300] or None))
        u = m.get("usage")
        if not u or m.get("model") == "<synthetic>":
            continue
        cc = u.get("cache_creation") if isinstance(u.get("cache_creation"), dict) else None
        cw = int(u.get("cache_creation_input_tokens") or 0)
        c1h = int(cc.get("ephemeral_1h_input_tokens") or 0) if cc else 0
        # senza lo split, tutta la scrittura è al prezzo di 5 minuti
        c5m = int(cc.get("ephemeral_5m_input_tokens") or 0) if cc else cw
        if cc and c5m + c1h == 0:
            c5m = cw
        cx.execute("INSERT OR REPLACE INTO chiamate VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
            m.get("id") or r.get("uuid") or "", r.get("requestId") or "", ts, ses,
            _progetto(r.get("cwd"), cartella), r.get("gitBranch"), m.get("model") or "?",
            int(bool(r.get("isSidechain"))), r.get("agentId"), r.get("attributionSkill"), r.get("attributionMcpServer"),
            int(u.get("input_tokens") or 0), int(u.get("output_tokens") or 0), c5m, c1h,
            int(u.get("cache_read_input_tokens") or 0)))


def aggiorna(root: Path | None = None, db: Path | None = None) -> int:
    """Legge solo ciò che è nuovo. Ritorna i file toccati."""
    root = root or PROJECTS
    toccati = 0
    with _lock, closing(connect(db)) as cx:
        noti = {p: (s, mt, off) for p, s, mt, off in cx.execute("SELECT path, size, mtime, offset FROM file")}
        files = []
        for p in root.rglob("*.jsonl"):
            try:
                st = p.stat()
            except OSError:
                continue
            k = noti.get(str(p))
            if k and (st.st_size, st.st_mtime) == k[:2]:
                continue
            files.append((p, st, k[2] if k and st.st_size >= k[2] else 0))
        grandi = sum(st.st_size - off for _, st, off in files) > 50e6
        turno_di: dict = {}
        for i, (p, st, off) in enumerate(files, 1):
            if grandi and i % 25 == 1:
                print(f"Archivio: file {i}/{len(files)}", flush=True)
            try:
                with p.open("rb") as f:
                    f.seek(off)
                    dati = f.read()
            except OSError:
                continue
            fine = dati.rfind(b"\n") + 1  # una riga incompleta in coda si rilegge alla prossima
            cartella = p.relative_to(root).parts[0] if p.is_relative_to(root) else p.parent.name
            _leggi(cx, dati[:fine].decode("utf-8", errors="replace").splitlines(), cartella, turno_di)
            cx.execute("INSERT OR REPLACE INTO file VALUES(?,?,?,?)", (str(p), st.st_size, st.st_mtime, off + fine))
            cx.commit()
            toccati += 1
    return toccati


def entries(db: Path | None = None) -> list[tuple[float, tuple]]:
    """Tutte le risposte archiviate nel formato di tokens: (ts, (input, output, cache_scritta, cache_letta))."""
    with closing(connect(db)) as cx:
        return [(ts, (i, o, a + b, c)) for ts, i, o, a, b, c in
                cx.execute("SELECT ts, input, output, cw_5m, cw_1h, cache_letta FROM chiamate")]


if __name__ == "__main__":
    import tempfile

    tmp = Path(tempfile.mkdtemp())
    root, db = tmp / "projects", tmp / "a.db"
    (root / "proj").mkdir(parents=True)
    f = root / "proj" / "s1.jsonl"

    def a(i, rid, out, **extra):
        u = {"input_tokens": 2, "output_tokens": out, "cache_creation_input_tokens": 100, "cache_read_input_tokens": 1000,
             "cache_creation": {"ephemeral_5m_input_tokens": 60, "ephemeral_1h_input_tokens": 40}}
        return {"type": "assistant", "timestamp": "2026-11-27T07:00:0%dZ" % i, "requestId": rid, "sessionId": "s1",
                "cwd": "C:\\x\\mio-progetto", "gitBranch": "main", "uuid": f"a{i}",
                "message": {"id": "m" + rid, "model": "claude-sonnet-5-5", "usage": u, **extra}}

    tool = {"content": [{"type": "tool_use", "id": "t1", "name": "Read", "input": {"file_path": "a.py"}}]}
    utente = {"type": "user", "timestamp": "2026-11-27T07:00:00Z", "sessionId": "s1", "uuid": "u1", "message": {"content": "ciao"}}
    esito = {"type": "user", "timestamp": "2026-11-27T07:00:03Z", "sessionId": "s1", "uuid": "u2",
             "message": {"content": [{"type": "tool_result", "tool_use_id": "t1", "is_error": True, "content": "x" * 40}]}}
    righe = [utente, a(1, "r1", 10, **tool), a(2, "r1", 20, **tool), esito]  # a(2) = duplicato di streaming di a(1)
    f.write_text("\n".join(map(json.dumps, righe)) + "\n", encoding="utf-8")
    assert aggiorna(root, db) == 1
    es = entries(db)
    assert es == [(es[0][0], (2, 20, 100, 1000))], es  # duplicato tenuto una volta, l'ultimo
    with closing(connect(db)) as cx:
        assert cx.execute("SELECT progetto, branch, cw_5m, cw_1h FROM chiamate").fetchall() == [("mio-progetto", "main", 60, 40)]
        assert cx.execute("SELECT nome, file_path, chars, errore, turno FROM tool").fetchall() == [("Read", "a.py", 40, 1, "u1")]
        assert cx.execute("SELECT count(*) FROM turni").fetchone()[0] == 1  # il tool_result non è un turno
    assert aggiorna(root, db) == 0  # nulla di nuovo: nessun file riletto
    with f.open("a", encoding="utf-8") as fh:  # solo la coda: l'ultima riga è incompleta e non conta ancora
        fh.write(json.dumps(a(5, "r2", 7)) + "\n" + '{"type":"assis')
    assert aggiorna(root, db) == 1 and len(entries(db)) == 2
    f.unlink()  # Claude Code cancella la trascrizione: i dati restano
    assert aggiorna(root, db) == 0 and len(entries(db)) == 2
    print("ok")
