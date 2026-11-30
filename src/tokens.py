"""
Token usati: totali per periodo e per giorno, sopra l'archivio delle trascrizioni (archivio.py).
Self-check: python src/tokens.py
"""

from __future__ import annotations

import json
import os
import threading
from datetime import datetime
from pathlib import Path

import archivio


def entries() -> list[tuple[float, tuple]]:
    """Tutte le risposte archiviate (input, output, cache scritta, cache letta); legge solo ciò che è nuovo."""
    archivio.aggiorna()
    return archivio.entries()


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
    t0 = datetime(2026, 11, 27, 8).timestamp()
    es = [(t0, (2, 20, 100, 1000)), (t0 + 3600, (1, 5, 0, 0))]
    t = total(es, 0)
    assert t == {"input": 3, "output": 25, "cache_scritta": 100, "cache_letta": 1000, "totale": 1128}, t
    assert total(es, t0 + 1)["totale"] == 6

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
    print("ok", len(entries()), "risposte archiviate")
