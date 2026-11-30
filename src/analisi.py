"""
Analisi dei token sopra l'archivio (archivio.py): query SQL e funzioni pure, nessuna rete.
Tutte le funzioni ricevono una connessione e un periodo [da, a) in secondi epoch.
I costi sono stime a prezzi API (prezzi.py); un modello senza prezzo conta in `senza_prezzo`, non come $0.
Self-check: python src/analisi.py
"""

from __future__ import annotations

import json
import re
from bisect import bisect_right
from pathlib import Path

import prezzi

CTX = "input + cw_5m + cw_1h + cache_letta"  # dimensione del contesto in una chiamata
EDIT = {"Edit", "Write", "NotebookEdit", "MultiEdit"}
PIANO = {"ExitPlanMode", "TodoWrite", "TaskCreate", "TaskUpdate", "mcp__ccd_turn__update_plan"}
ESPLORA = {"Read", "Grep", "Glob", "LS", "WebFetch", "WebSearch"}
SHELL = {"Bash", "PowerShell"}
TEST = re.compile(r"\b(pytest|unittest|jest|vitest|(npm|yarn|pnpm)( run)? test|go test|cargo test|dotnet test|mvn test)\b")
ATTIVITA = ("Codifica", "Debug", "Test", "Esplorazione", "Pianificazione", "Delegazione", "Shell e altro", "Conversazione")
GRANDE = 10_000  # token: un singolo risultato di tool oltre questa soglia è "grosso"
CONTESTO_ALTO = 150_000


def _riga(k) -> dict:
    return {"k": k, "chiamate": 0, "input": 0, "output": 0, "cache_scritta": 0, "cache_letta": 0, "costo": 0.0, "senza_prezzo": 0}


def _somma(r: dict, modello, n, i, o, c5, c1, letta) -> None:
    r["chiamate"] += n; r["input"] += i; r["output"] += o; r["cache_scritta"] += c5 + c1; r["cache_letta"] += letta
    c = prezzi.costo(modello, i, o, c5, c1, letta)
    if c is None:
        r["senza_prezzo"] += n
    else:
        r["costo"] += c


def _fine(r: dict) -> dict:
    r["totale"] = r["input"] + r["output"] + r["cache_scritta"] + r["cache_letta"]
    r["costo"] = round(r["costo"], 4)
    return r


def _gruppo(cx, chiave: str, da: float, a: float, dove: str = "") -> list[dict]:
    """Token e costo per `chiave` (espressione SQL fissa, mai input dell'utente), ordinati per costo."""
    out: dict = {}
    for k, m, *v in cx.execute(
            f"SELECT {chiave}, modello, count(*), sum(input), sum(output), sum(cw_5m), sum(cw_1h), sum(cache_letta) "
            f"FROM chiamate WHERE ts >= ? AND ts < ? {dove} GROUP BY 1, 2", (da, a)):
        _somma(out.setdefault(k, _riga(k)), m, *v)
    return sorted(map(_fine, out.values()), key=lambda r: (-r["costo"], -r["totale"]))


def per_modello(cx, da, a): return _gruppo(cx, "modello", da, a)
def per_progetto(cx, da, a): return _gruppo(cx, "progetto", da, a)
def per_branch(cx, da, a): return _gruppo(cx, "COALESCE(branch, '?')", da, a)
def per_skill(cx, da, a): return _gruppo(cx, "skill", da, a, "AND skill IS NOT NULL")
def per_mcp(cx, da, a): return _gruppo(cx, "mcp", da, a, "AND mcp IS NOT NULL")


def per_giorno(cx, da, a) -> list[dict]:
    return sorted(_gruppo(cx, "strftime('%Y-%m-%d', ts, 'unixepoch', 'localtime')", da, a), key=lambda r: r["k"])


def riepilogo(cx, da, a) -> dict:
    t = _riga("tot")
    for r in per_modello(cx, da, a):
        for k in ("chiamate", "input", "output", "cache_scritta", "cache_letta", "costo", "senza_prezzo"):
            t[k] += r[k]
    t["sessioni"] = cx.execute("SELECT count(DISTINCT sessione) FROM chiamate WHERE ts >= ? AND ts < ?", (da, a)).fetchone()[0]
    t["giorni"] = cx.execute("SELECT count(DISTINCT strftime('%Y-%m-%d', ts, 'unixepoch', 'localtime')) FROM chiamate WHERE ts >= ? AND ts < ?", (da, a)).fetchone()[0]
    t["riletture"] = round(t["cache_letta"] / t["cache_scritta"], 1) if t["cache_scritta"] else 0  # quante volte si rilegge ciò che si è scritto
    t["contesto_medio"] = round((t["input"] + t["cache_scritta"] + t["cache_letta"]) / t["chiamate"]) if t["chiamate"] else 0
    return _fine(t)


def sessioni(cx, da, a, limite: int = 200) -> list[dict]:
    out: dict = {}
    for sid, m, ts0, ts1, side, ctx, prog, br, *v in cx.execute(
            f"SELECT sessione, modello, min(ts), max(ts), sum(sidechain), max({CTX}), max(progetto), max(branch), "
            "count(*), sum(input), sum(output), sum(cw_5m), sum(cw_1h), sum(cache_letta) "
            "FROM chiamate WHERE ts >= ? AND ts < ? GROUP BY 1, 2", (da, a)):
        r = out.setdefault(sid, {**_riga(sid), "inizio": ts0, "fine": ts1, "sidechain": 0, "contesto_max": 0, "progetto": prog, "branch": br})
        r["inizio"], r["fine"] = min(r["inizio"], ts0), max(r["fine"], ts1)
        r["sidechain"] += side; r["contesto_max"] = max(r["contesto_max"], ctx)
        _somma(r, m, *v)
    rows = sorted(map(_fine, out.values()), key=lambda r: (-r["costo"], -r["totale"]))[:limite]
    for r in rows:
        r["durata_min"] = round((r["fine"] - r["inizio"]) / 60)
        r["quota_subagent"] = round(r["sidechain"] / r["chiamate"], 2) if r["chiamate"] else 0
    return rows


def sessione(cx, sid: str) -> dict:
    """Dettaglio: curva del contesto (solo conversazione principale) e tool usati."""
    curva = [[ts, ctx, cw] for ts, ctx, cw in cx.execute(
        f"SELECT ts, {CTX}, cw_5m + cw_1h FROM chiamate WHERE sessione = ? AND sidechain = 0 ORDER BY ts", (sid,))]
    tools = [{"k": n, "chiamate": c, "token": round(ch / 4), "errori": e} for n, c, ch, e in cx.execute(
        "SELECT nome, count(*), sum(chars), sum(errore) FROM tool WHERE sessione = ? GROUP BY 1 ORDER BY 3 DESC LIMIT 12", (sid,))]
    turni = cx.execute("SELECT count(*) FROM turni WHERE sessione = ?", (sid,)).fetchone()[0]
    return {"curva": curva, "tool": tools, "turni": turni}


def tool(cx, da, a) -> list[dict]:
    """Quanto testo ogni tool fa entrare nel contesto (token = caratteri / 4, una stima)."""
    return [{"k": n, "chiamate": c, "token": round(ch / 4), "medi": round(ch / 4 / c), "errori": e,
             "grossi": g} for n, c, ch, e, g in cx.execute(
        "SELECT nome, count(*), sum(chars), sum(errore), sum(chars > ?) FROM tool WHERE ts >= ? AND ts < ? "
        "GROUP BY 1 ORDER BY 3 DESC", (GRANDE * 4, da, a))]


def classifica(tools: list[tuple]) -> tuple[str, bool]:
    """
    (attività, ripetuto) di un turno, da [(nome, errore, comando)] in ordine di tempo. Regole deterministiche:
    Delegazione se parte un subagent; con modifiche ai file, Debug se prima di una modifica un tool è fallito
    (si è dovuto correggere), altrimenti Codifica; poi Pianificazione, Test, Esplorazione, Shell e altro.
    """
    nomi = {n for n, _, _ in tools}
    if not tools:
        return "Conversazione", False
    if nomi & {"Task", "Agent"}:
        return "Delegazione", False
    if nomi & EDIT:
        fallito = False
        for n, err, _ in tools:
            if n in EDIT and fallito:
                return "Debug", True
            fallito = fallito or bool(err)
        return "Codifica", False
    if nomi & PIANO:
        return "Pianificazione", False
    if any(n in SHELL and c and TEST.search(c) for n, _, c in tools):
        return "Test", False
    if nomi <= ESPLORA:
        return "Esplorazione", False
    return "Shell e altro", False


def attivita(cx, da, a) -> dict:
    """Costo e numero di turni per categoria, più la quota di modifiche riuscite al primo colpo (one-shot)."""
    turni = {u: (s, ts) for u, s, ts in cx.execute("SELECT uuid, sessione, ts FROM turni WHERE ts >= ? AND ts < ?", (da, a))}
    per_turno: dict = {u: [] for u in turni}
    for t, n, err, cmd in cx.execute("SELECT turno, nome, errore, cmd FROM tool WHERE ts >= ? AND ts < ? ORDER BY ts", (da, a)):
        if t in per_turno:
            per_turno[t].append((n, err, cmd))
    cat = {u: classifica(t) for u, t in per_turno.items()}
    inizi: dict = {}
    for u, (s, ts) in sorted(turni.items(), key=lambda x: x[1][1]):
        inizi.setdefault(s, []).append((ts, u))
    righe = {k: _riga(k) | {"turni": 0} for k in ATTIVITA}
    for u, (c, _) in cat.items():
        righe[c]["turni"] += 1
    for s, ts, m, *v in cx.execute(
            "SELECT sessione, ts, modello, 1, input, output, cw_5m, cw_1h, cache_letta FROM chiamate WHERE ts >= ? AND ts < ?", (da, a)):
        lista = inizi.get(s)
        i = bisect_right([t for t, _ in lista], ts) - 1 if lista else -1
        if i >= 0:
            _somma(righe[cat[lista[i][1]][0]], m, *v)
    modifiche = [r for c, r in cat.values() if c in ("Codifica", "Debug")]
    return {"categorie": [_fine(righe[k]) for k in ATTIVITA],
            "turni_modifica": len(modifiche),
            "one_shot": round(1 - sum(modifiche) / len(modifiche), 3) if modifiche else None}


def _mcp_configurati() -> list[str]:
    try:
        return sorted(json.loads((Path.home() / ".claude.json").read_text(encoding="utf-8")).get("mcpServers", {}))
    except (OSError, ValueError, AttributeError):
        return []


def ottimizza(cx, da, a, mcp_configurati=None) -> list[dict]:
    """Cosa consuma token senza valore. Ogni voce: titolo, spiegazione, cosa fare, risparmio stimato (token e/o $)."""
    out = []
    rile = cx.execute(
        "SELECT file_path, count(*) n, sum(chars) FROM tool WHERE nome = 'Read' AND file_path IS NOT NULL AND ts >= ? AND ts < ? "
        "GROUP BY sessione, file_path HAVING n >= 3", (da, a)).fetchall()
    if rile:
        voci = sorted(((round(ch / 4 * (n - 1) / n), Path(f).name, n) for f, n, ch in rile), reverse=True)
        out.append({"id": "riletture", "titolo": "File riletti più volte nella stessa sessione",
                    "testo": f"{len(rile)} file letti 3 volte o più nella stessa sessione: ogni rilettura rimette lo stesso testo nel contesto.",
                    "azione": "Dopo la prima lettura lavora a memoria o con Grep sulle righe che servono; per i file che servono sempre, mettili in CLAUDE.md in sintesi.",
                    "token": sum(v[0] for v in voci), "costo": None,
                    "voci": [{"k": f"{nome} ({n} volte)", "v": t} for t, nome, n in voci[:8]]})
    grossi = cx.execute("SELECT nome, count(*), sum(chars / 4 - ?) FROM tool WHERE chars > ? AND ts >= ? AND ts < ? GROUP BY 1 ORDER BY 3 DESC",
                        (GRANDE, GRANDE * 4, da, a)).fetchall()
    if grossi:
        out.append({"id": "grossi", "titolo": "Risultati di tool molto grandi",
                    "testo": f"{sum(g[1] for g in grossi)} risultati oltre {GRANDE // 1000}k token: restano nel contesto e vengono riletti a ogni chiamata successiva.",
                    "azione": "Restringi le richieste (Grep con pattern, Read con offset e limit, comandi con head/tail) o delega l'esplorazione a un subagent.",
                    "token": sum(g[2] for g in grossi), "costo": None,
                    "voci": [{"k": f"{n} ({c} {'risultato' if c == 1 else 'risultati'})", "v": t} for n, c, t in grossi[:8]]})
    alto = _riga("alto")
    for m, *v in cx.execute(
            f"SELECT modello, count(*), sum(input), sum(output), sum(cw_5m), sum(cw_1h), sum(cache_letta) FROM chiamate "
            f"WHERE sidechain = 0 AND {CTX} > ? AND ts >= ? AND ts < ? GROUP BY 1", (CONTESTO_ALTO, da, a)):
        _somma(alto, m, *v)
    if alto["chiamate"]:
        sess = cx.execute(f"SELECT count(DISTINCT sessione) FROM chiamate WHERE sidechain = 0 AND {CTX} > ? AND ts >= ? AND ts < ?",
                          (CONTESTO_ALTO, da, a)).fetchone()[0]
        out.append({"id": "contesto", "titolo": "Sessioni con contesto molto grande",
                    "testo": f"{alto['chiamate']} chiamate in {sess} sessioni con oltre {CONTESTO_ALTO // 1000}k token di contesto: ognuna rilegge tutto.",
                    "azione": "Con /compact a metà lavoro, o /clear tra un compito e l'altro, il contesto riparte piccolo. Il costo indicato è quello di quelle chiamate, non il risparmio.",
                    "token": None, "costo": round(alto["costo"], 2), "voci": []})
    ora = _riga("1h")
    for m, c5, c1 in cx.execute("SELECT modello, sum(cw_5m), sum(cw_1h) FROM chiamate WHERE ts >= ? AND ts < ? GROUP BY 1", (da, a)):
        p = prezzi.prezzo(m)
        if p and c1 and "cache_creation_input_token_cost" in p and "cache_creation_input_token_cost_above_1hr" in p:
            ora["costo"] += c1 * (p["cache_creation_input_token_cost_above_1hr"] - p["cache_creation_input_token_cost"])
            ora["cache_scritta"] += c1
    if ora["costo"] > 0:
        scritti = f"{ora['cache_scritta']:,}".replace(",", ".")  # separatore delle migliaia all'italiana, solo sul numero
        out.append({"id": "cache1h", "titolo": "Cache da 1 ora",
                    "testo": f"{scritti} token scritti con cache da 1 ora, che costa più di quella da 5 minuti.",
                    "azione": "Solo informativo: la scelta la fa Claude Code. Vale la pena se riprendi spesso le stesse sessioni dopo pause lunghe.",
                    "token": None, "costo": round(ora["costo"], 2), "voci": []})
    usati = {n.split("__")[1] for (n,) in cx.execute("SELECT DISTINCT nome FROM tool WHERE nome LIKE 'mcp__%' AND ts >= ? AND ts < ?", (da, a)) if n.count("__") >= 2}
    usati |= {m for (m,) in cx.execute("SELECT DISTINCT mcp FROM chiamate WHERE mcp IS NOT NULL AND ts >= ? AND ts < ?", (da, a))}
    mai = [s for s in (_mcp_configurati() if mcp_configurati is None else mcp_configurati) if s not in usati]
    if mai:
        out.append({"id": "mcp", "titolo": "Server MCP configurati e mai usati",
                    "testo": f"Nel periodo non è stato chiamato nessun tool di: {', '.join(mai)}. I loro strumenti occupano contesto a ogni sessione.",
                    "azione": "Disattivali (claude mcp remove) o attivali solo nei progetti che li usano.",
                    "token": None, "costo": None, "voci": [{"k": s, "v": None} for s in mai]})
    return out


if __name__ == "__main__":
    import tempfile
    from contextlib import closing

    import archivio

    # classificazione dei turni
    t = lambda *x: [(n, e, c) for n, e, c in x]  # noqa: E731
    assert classifica([]) == ("Conversazione", False)
    assert classifica(t(("Read", 0, None), ("Edit", 0, None))) == ("Codifica", False)
    assert classifica(t(("Bash", 1, "x"), ("Edit", 0, None))) == ("Debug", True)  # fallito, poi corretto: un tentativo in più
    assert classifica(t(("Edit", 0, None), ("Bash", 1, "x"))) == ("Codifica", False)  # l'errore dopo l'ultima modifica non è una correzione
    assert classifica(t(("Bash", 0, "python -m pytest -q"))) == ("Test", False)
    assert classifica(t(("Read", 0, None), ("Grep", 0, None))) == ("Esplorazione", False)
    assert classifica(t(("Task", 0, None), ("Edit", 0, None))) == ("Delegazione", False)
    assert classifica(t(("ExitPlanMode", 0, None))) == ("Pianificazione", False)
    assert classifica(t(("Bash", 0, "ls"))) == ("Shell e altro", False)

    tmp = Path(tempfile.mkdtemp())
    prezzi.CACHE = tmp / "p.json"; prezzi.URL = "http://127.0.0.1:9/x"  # niente rete nel test
    with closing(archivio.connect(tmp / "a.db")) as cx:
        M = "claude-sonnet-5-5"
        for i, (ts, ses, ctx_cr) in enumerate([(100, "s1", 1_000_000), (200, "s1", 200_000), (300, "s2", 10)]):
            cx.execute("INSERT INTO chiamate VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                       (f"m{i}", "r", ts, ses, "prog", "main", M, 0, None, None, "playwright" if i == 0 else None, 10, 5, 100, 0, ctx_cr))
        cx.execute("INSERT INTO chiamate VALUES('x','r',250,'s1','prog','main','modello-ignoto',1,NULL,NULL,NULL,1,1,0,0,0)")
        cx.execute("INSERT INTO turni VALUES('u1','s1',90,5)")
        for i in range(3):  # stesso file letto tre volte, 4000 caratteri (1000 token) ciascuna
            cx.execute("INSERT INTO tool VALUES(?,?,?,?,?,?,?,?,?)", (f"t{i}", 110 + i, "s1", "u1", "Read", "C:/x/a.py", None, 4000, 0))
        cx.execute("INSERT INTO tool VALUES('t9',150,'s1','u1','Edit',NULL,NULL,0,0)")
        cx.commit()
        r = riepilogo(cx, 0, 1000)
        assert r["chiamate"] == 4 and r["sessioni"] == 2 and r["senza_prezzo"] == 1, r  # il modello ignoto non vale $0
        assert [x["k"] for x in sessioni(cx, 0, 1000)][0] == "s1"
        assert sessione(cx, "s1")["curva"][0][:2] == [100, 10 + 100 + 1_000_000]  # il subagent (sidechain) non è nella curva
        assert tool(cx, 0, 1000)[0]["k"] == "Read" and tool(cx, 0, 1000)[0]["medi"] == 1000
        at = attivita(cx, 0, 1000)
        assert at["categorie"][0]["turni"] == 1 and at["one_shot"] == 1.0 and at["categorie"][0]["chiamate"] >= 2, at
        o = {x["id"]: x for x in ottimizza(cx, 0, 1000, mcp_configurati=["playwright", "jupyter"])}
        assert o["riletture"]["token"] == 2000 and o["contesto"]["costo"] > 0, o  # 3 letture da 1000: 2 sono di troppo
        assert [v["k"] for v in o["mcp"]["voci"]] == ["jupyter"], o["mcp"]
    print("ok")
