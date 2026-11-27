"""
Token usati, letti dalle trascrizioni di Claude Code (~/.claude/projects/**/*.jsonl).

Ogni risposta dell'assistente ha message.usage; lo streaming la scrive più volte,
quindi si deduplica su (message.id, requestId). Self-check: python src/tokens.py
"""

from __future__ import annotations

import json
import os
import threading
import time
from datetime import datetime
from pathlib import Path

PROJECTS = Path.home() / ".claude" / "projects"
DAYS = 15
KEYS = ("input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")

_cache: dict[Path, tuple[float, int, dict]] = {}  # file -> (mtime, size, {chiave: (ts, conteggi)})
_lock = threading.Lock()


def parse(lines) -> dict:
    out = {}
    for line in lines:
        if '"usage"' not in line:  # filtro veloce: la maggior parte delle righe non serve
            continue
        try:
            r = json.loads(line)
        except ValueError:
            continue
        m = r.get("message") or {}
        u = m.get("usage")
        if r.get("type") != "assistant" or not u or "timestamp" not in r:
            continue
        ts = datetime.fromisoformat(r["timestamp"].replace("Z", "+00:00")).timestamp()
        out[(m.get("id"), r.get("requestId"))] = (ts, tuple(int(u.get(k) or 0) for k in KEYS))
    return out


def entries() -> list[tuple[float, tuple]]:
    """Tutte le risposte degli ultimi DAYS giorni; rilegge solo i file cambiati."""
    cut = time.time() - DAYS * 86400
    with _lock:
        merged = {}
        for p in PROJECTS.rglob("*.jsonl"):
            try:
                st = p.stat()
            except OSError:
                continue
            if st.st_mtime < cut:
                continue
            c = _cache.get(p)
            if not c or c[:2] != (st.st_mtime, st.st_size):
                # ponytail: rilegge tutto il file cambiato; leggere solo la coda se diventa lento
                with p.open(encoding="utf-8", errors="replace") as f:
                    c = _cache[p] = (st.st_mtime, st.st_size, parse(f))
            merged.update(c[2])
        return [v for v in merged.values() if v[0] >= cut]


def total(es, a: float, b: float = float("inf")) -> dict:
    """Somma dei token con timestamp in [a, b)."""
    s = [0, 0, 0, 0]
    for ts, c in es:
        if a <= ts < b:
            s = [x + y for x, y in zip(s, c)]
    return {"input": s[0], "output": s[1], "cache_scritta": s[2], "cache_letta": s[3], "totale": sum(s)}


def daily(es) -> dict[str, dict]:
    """Token per giorno (ora locale), con la stessa ripartizione di total()."""
    by: dict[str, list] = {}
    for ts, c in es:
        by.setdefault(datetime.fromtimestamp(ts).date().isoformat(), []).append((ts, c))
    return {d: total(v, 0) for d, v in by.items()}


def write_atomic(path: Path, text: str) -> None:
    """Scrive su un .tmp e poi lo scambia: un crash a metà non lascia il file vuoto o troncato."""
    path.parent.mkdir(exist_ok=True)
    tmp = path.with_name(f"{path.name}.{threading.get_ident()}.tmp")  # un tmp per thread: il server è multithread
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def keep(path: Path, days: dict[str, dict]) -> list[dict]:
    """
    Unisce i totali giornalieri a quelli salvati in `path` e li riscrive se cambiati.
    Per ogni giorno vince il totale più alto: le trascrizioni vengono cancellate
    da Claude Code dopo qualche settimana e il primo giorno della finestra è parziale.
    """
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
    except OSError:
        saved = {}
    except ValueError:  # file illeggibile: lo si mette da parte invece di sovrascrivere lo storico
        os.replace(path, path.with_name(path.name + ".corrotto"))
        saved = {}
    merged = dict(saved)
    for d, t in days.items():
        if t["totale"] >= merged.get(d, {}).get("totale", -1):
            merged[d] = t
    if merged != saved:
        write_atomic(path, json.dumps(merged, indent=1, sort_keys=True))
    return [{"data": d, **t} for d, t in sorted(merged.items())]


if __name__ == "__main__":
    rows = [
        '{"type":"assistant","timestamp":"2026-11-27T07:00:00Z","requestId":"r1","message":{"id":"m1","usage":{"input_tokens":2,"output_tokens":10,"cache_creation_input_tokens":100,"cache_read_input_tokens":1000}}}',
        '{"type":"assistant","timestamp":"2026-11-27T07:00:01Z","requestId":"r1","message":{"id":"m1","usage":{"input_tokens":2,"output_tokens":20,"cache_creation_input_tokens":100,"cache_read_input_tokens":1000}}}',
        '{"type":"user","timestamp":"2026-11-27T07:00:02Z","message":{"content":"usage"}}',
        '{"type":"assistant","timestamp":"2026-11-27T09:00:00Z","requestId":"r2","message":{"id":"m2","usage":{"input_tokens":1,"output_tokens":5}}}',
    ]
    es = list(parse(rows).values())
    assert len(es) == 2, es  # duplicato di streaming tenuto una volta (l'ultimo)
    t = total(es, 0)
    assert t == {"input": 3, "output": 25, "cache_scritta": 100, "cache_letta": 1000, "totale": 1128}, t
    assert total(es, es[1][0])["totale"] == 6

    import tempfile
    f = Path(tempfile.mkdtemp()) / "token_giorni.json"
    f.write_text('{"2026-10-01": {"totale": 50}, "2026-11-27": {"totale": 9999}}')
    rows = keep(f, daily(es))
    assert [r["data"] for r in rows] == ["2026-10-01", "2026-11-27"], rows  # giorno vecchio conservato
    assert rows[1]["totale"] == 9999, rows  # trascrizione parziale non abbassa il salvato
    f.write_text('{"2026-10-01": {"tot')  # file troncato: messo da parte, non perso
    keep(f, {})
    assert f.with_name(f.name + ".corrotto").read_text().startswith('{"2026-10-01"')
    assert not list(f.parent.glob("*.tmp"))
    print("ok", len(entries()), "risposte negli ultimi", DAYS, "giorni")
