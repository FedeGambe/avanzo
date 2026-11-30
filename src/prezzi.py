"""
Prezzi dei modelli Claude per token (dollari, prezzi API pubblici: una stima, non una fattura).

Fonte: tabella LiteLLM da GitHub, in cache 24 h in data/prezzi.json. Senza rete si usa la cache
anche se vecchia, e in mancanza anche di quella la tabella incorporata qui sotto.
Un modello senza prezzo dà None: mai uno 0 silenzioso. Self-check: python src/prezzi.py
"""

from __future__ import annotations

import json
import re
import time
import urllib.request
from pathlib import Path

URL = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json"
CACHE = Path(__file__).resolve().parent.parent / "data" / "prezzi.json"
TTL = 24 * 3600

CAMPI = ("input_cost_per_token", "output_cost_per_token", "cache_creation_input_token_cost",
         "cache_read_input_token_cost", "cache_creation_input_token_cost_above_1hr")


def _p(i, o, w, r, h):  # $ per milione di token → $ per token
    return dict(zip(CAMPI, (i / 1e6, o / 1e6, w / 1e6, r / 1e6, h / 1e6)))


# Ripiego offline (LiteLLM, 30/11/2026): per Claude Code ormai bastano questi.
INCORPORATA = {
    "claude-opus-5-5": _p(4, 20, 5, .2, 8),
    "claude-sonnet-5-5": _p(2, 10, 2.5, .1, 4),
    "claude-sonnet-5": _p(2, 10, 2.5, .2, 4),
    "claude-sonnet-4-5": _p(3, 15, 3.75, .3, 6),
    "claude-haiku-5-5": _p(.1, .5, .125, .01, .2),
}

_tabella: tuple[float, dict] | None = None


def _scarica() -> dict:
    with urllib.request.urlopen(URL, timeout=5) as r:
        tutto = json.load(r)
    return {k: {c: v[c] for c in CAMPI if c in v} for k, v in tutto.items() if "claude" in k and isinstance(v, dict)}


def tabella() -> dict:
    global _tabella
    if _tabella and time.time() - _tabella[0] < 3600:
        return _tabella[1]
    t = None
    try:
        vecchia = time.time() - CACHE.stat().st_mtime > TTL
        t = json.loads(CACHE.read_text(encoding="utf-8")) if not vecchia else None
    except (OSError, ValueError):
        vecchia = True
    if t is None:
        try:
            t = _scarica()
            CACHE.parent.mkdir(exist_ok=True)
            CACHE.write_text(json.dumps(t), encoding="utf-8")
        except (OSError, ValueError):  # rete assente o risposta illeggibile: cache vecchia, poi tabella incorporata
            try:
                t = json.loads(CACHE.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                t = {}
    t = {**INCORPORATA, **t}  # la tabella scaricata vince, ma i modelli incorporati non spariscono mai
    _tabella = (time.time(), t)
    return t


def _chiavi(modello: str):
    m = modello
    yield m
    m = re.sub(r"^(?:[a-z]{2}\.|global\.)?(?:anthropic[./])?", "", m)  # us.anthropic.claude-… su Bedrock
    yield m
    m = re.sub(r"(-\d{8}|@\d{8})(-v\d+:\d+)?$", "", m)  # suffisso di data
    yield m
    yield "anthropic/" + m


def prezzo(modello: str) -> dict | None:
    t = tabella()
    return next((t[k] for k in _chiavi(modello) if k in t), None)


def costo(modello: str, input: int, output: int, cw_5m: int, cw_1h: int, letta: int) -> float | None:
    p = prezzo(modello)
    if not p or "input_cost_per_token" not in p:
        return None
    i = p["input_cost_per_token"]
    scrittura = p.get("cache_creation_input_token_cost", i * 1.25)
    una_ora = p.get("cache_creation_input_token_cost_above_1hr", i * 2)
    return (input * i + output * p.get("output_cost_per_token", 0) + cw_5m * scrittura
            + cw_1h * una_ora + letta * p.get("cache_read_input_token_cost", i * .1))


if __name__ == "__main__":
    # senza rete e senza cache: solo la tabella incorporata
    URL = "http://127.0.0.1:9/x"
    CACHE = Path(__import__("tempfile").mkdtemp()) / "p.json"
    c = costo("claude-sonnet-5-5", 1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000)
    assert abs(c - (2 + 10 + 2.5 + 4 + .1)) < 1e-9, c
    assert prezzo("us.anthropic.claude-opus-5-5-20261001-v1:0") == INCORPORATA["claude-opus-5-5"]  # Bedrock e data
    assert costo("modello-sconosciuto", 1, 1, 1, 1, 1) is None
    assert not CACHE.exists()  # nessuna cache scritta se il download fallisce
    print("ok")
