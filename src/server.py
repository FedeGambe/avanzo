"""
Avanzo — server locale (solo libreria standard).

  POST /event   limiti d'uso dal mod tempo (hooks/register.ts)
  GET  /        pagina con piano e previsione
  GET  /impostazioni  orario di lavoro
  GET  /api     configurazione + piano + previsione in JSON
  POST /config  salva giorni e fasce orarie

Uso: python src/server.py [--port 8766]
"""

from __future__ import annotations

import argparse
import json
import webbrowser
from contextlib import closing
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import analisi
import archivio
import tokens
from plan import best_ping, burn_series, daily_usage, fasce_min, forecast, forecast_5h, hm, rate_today, windows_today

ROOT = Path(__file__).resolve().parent.parent
DATA = archivio.DATA
CONFIG = DATA / "config.json"
LAST = DATA / "limits.json"
STORICO = DATA / "storico.jsonl"  # una riga per misura: {t, kind, pct, resetsAt}
TOKEN_GIORNI = DATA / "token_giorni.json"  # {data: totali del giorno}, conservato oltre la vita delle trascrizioni
DEFAULT = {"giorni": [0, 1, 2, 3, 4], "fasce": [["08:30", "13:00"], ["14:30", "17:30"]], "ping_da": "05:00"}


def load(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def save(path: Path, obj) -> None:
    tokens.write_atomic(path, json.dumps(obj, indent=2))


def record(limits: list[dict], now: str) -> None:
    """Accoda le misure allo storico, solo se cambiate rispetto all'ultima."""
    prev = {}
    for s in load_storico():
        prev[s["kind"]] = (s["pct"], s["resetsAt"])
    rows = [{"t": now, "kind": l["kind"], "pct": float(l.get("percentUsed", 0)), "resetsAt": l["resetsAt"]}
            for l in limits if prev.get(l["kind"]) != (float(l.get("percentUsed", 0)), l["resetsAt"])]
    if rows:
        DATA.mkdir(exist_ok=True)
        with STORICO.open("a", encoding="utf-8") as f:
            f.writelines(json.dumps(r) + "\n" for r in rows)


def load_storico() -> list[dict]:
    # ponytail: rilegge tutto il file a ogni richiesta; poche centinaia di righe
    # al giorno, se diventa lento tenere solo le ultime settimane.
    try:
        return [json.loads(l) for l in STORICO.read_text(encoding="utf-8").splitlines() if l.strip()]
    except OSError:
        return []


def valid(cfg: dict) -> dict:
    """La config arriva dalla pagina: controlla prima di salvarla."""
    giorni = sorted({int(g) for g in cfg["giorni"] if 0 <= int(g) <= 6})
    out = {"giorni": giorni, "fasce": [[a, b] for a, b in cfg["fasce"]], "ping_da": cfg.get("ping_da", "05:00")}
    fasce = fasce_min(out)  # solleva se un orario non è HH:MM
    hm(out["ping_da"])  # idem: un ping_da vuoto romperebbe /api a ogni caricamento
    sovrapposte = any(fasce[i][1] > fasce[i + 1][0] for i in range(len(fasce) - 1))
    if not giorni or not fasce or sovrapposte or any(a >= b for a, b in fasce):
        raise ValueError("config non valida")
    return out


def api() -> dict:
    cfg = load(CONFIG, DEFAULT)
    limits = load(LAST, {"rate_limits": [], "ricevuto": None})
    now = datetime.now().astimezone()
    storico = load_storico()
    da = (now - timedelta(days=8)).isoformat()
    out = {"config": cfg, "piano": best_ping(cfg), "ricevuto": limits["ricevuto"],
           "storico": [s for s in storico if s["t"] >= da],  # ponytail: confronto tra ISO, stesso fuso
           "giornaliero": daily_usage(storico)[-14:], "finestre_oggi": windows_today(storico, now)}
    es = tokens.entries()
    oggi = now.replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
    out["token"] = {"oggi": tokens.total(es, oggi), "giornaliero": tokens.keep(TOKEN_GIORNI, tokens.daily(es))}
    for lim in limits["rate_limits"]:
        at = datetime.fromisoformat(lim["resetsAt"]).astimezone()
        pct = float(lim.get("percentUsed", 0))
        if at <= now:
            continue  # finestra già ripartita, dato vecchio
        if lim["kind"] == "seven_day":
            out["settimana"] = forecast(cfg, pct, at, now)
            out["settimana"]["ritmo_oggi"] = rate_today(cfg, storico, pct, at, now)
            out["settimana"]["consumo"] = burn_series(storico, at, now)
            out["token"]["settimana"] = tokens.total(es, (at - timedelta(days=7)).timestamp())
        elif lim["kind"] == "five_hour":
            out["sessione"] = forecast_5h(cfg, pct, at, now)
            out["token"]["sessione"] = tokens.total(es, (at - timedelta(hours=5)).timestamp())
    return out


def periodo(q: dict) -> tuple[float, float]:
    """[da, a) in secondi dai parametri YYYY-MM-DD (giorno di `a` incluso, ora locale); senza `da` è tutto lo storico."""
    giorno = lambda k: datetime.strptime(q[k][0], "%Y-%m-%d").astimezone() if q.get(k) else None  # noqa: E731
    da, a = giorno("da"), giorno("a")
    return (da.timestamp() if da else 0.0), ((a + timedelta(days=1)).timestamp() if a else datetime.now().timestamp() + 1)


def api_analisi(q: dict) -> dict:
    """Le pagine di analisi chiedono una vista alla volta, sullo stesso periodo."""
    vista = (q.get("vista") or [""])[0]
    if vista not in ("token", "sessioni", "tool", "ottimizza"):
        raise ValueError("vista sconosciuta")
    da, a = periodo(q)
    archivio.aggiorna()
    with closing(archivio.connect()) as cx:
        elenco = [r[0] for r in cx.execute("SELECT DISTINCT progetto FROM chiamate WHERE progetto IS NOT NULL ORDER BY 1")]
        prog = (q.get("progetto") or [""])[0]
        if prog:  # viste temporanee con lo stesso nome ombreggiano le tabelle: ogni query di analisi filtra da sola
            lit = "'" + prog.replace("'", "''") + "'"
            dei = f"sessione IN (SELECT sessione FROM main.chiamate WHERE progetto = {lit})"
            cx.execute(f"CREATE TEMP VIEW chiamate AS SELECT * FROM main.chiamate WHERE progetto = {lit}")
            cx.execute(f"CREATE TEMP VIEW tool AS SELECT * FROM main.tool WHERE {dei}")
            cx.execute(f"CREATE TEMP VIEW turni AS SELECT * FROM main.turni WHERE {dei}")
        out = _vista(cx, vista, da, a, q)
        return out if q.get("sessione") else {**out, "elenco_progetti": elenco}


def _vista(cx, vista, da, a, q) -> dict:
    if q.get("sessione"):
        return analisi.sessione(cx, q["sessione"][0])
    if vista == "token":
        prima = (max(0.0, da - (a - da)), da) if da else None  # il periodo di pari durata subito prima
        return {"da": da, "a": a, "riepilogo": analisi.riepilogo(cx, da, a),
                "precedente": analisi.riepilogo(cx, *prima) if prima else None,
                "giorni": analisi.per_giorno(cx, da, a), "modelli": analisi.per_modello(cx, da, a),
                "progetti": analisi.per_progetto(cx, da, a), "branch": analisi.per_branch(cx, da, a),
                "skill": analisi.per_skill(cx, da, a), "mcp": analisi.per_mcp(cx, da, a)}
    if vista == "sessioni":
        return {"sessioni": analisi.sessioni(cx, da, a)}
    if vista == "tool":
        return {"tool": analisi.tool(cx, da, a), "attivita": analisi.attivita(cx, da, a)}
    return {"voci": analisi.ottimizza(cx, da, a)}


class Handler(BaseHTTPRequestHandler):
    def _send(self, code: int, body: bytes = b"", ctype: str = "application/json") -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")  # server locale: dopo un aggiornamento il browser non deve riusare JS/CSS vecchi
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        return json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))

    def _locale(self) -> bool:
        """Solo richieste dirette alla macchina: blocca DNS rebinding (Host) e pagine web altrui (Origin)."""
        def host(v): return urlsplit(v if "//" in v else "//" + v).hostname
        o = self.headers.get("Origin")
        if host(self.headers.get("Host", "")) in ("127.0.0.1", "localhost") and (not o or host(o) in ("127.0.0.1", "localhost")):
            return True
        self._send(403, b'{"errore": "forbidden"}')
        return False

    def do_GET(self):
        if not self._locale():
            return
        html = "text/html; charset=utf-8"
        files = {  # elenco chiuso: niente percorsi arbitrari dal browser
            "/": ("index.html", html), "/impostazioni": ("impostazioni.html", html),
            "/app.js": ("app.js", "text/javascript; charset=utf-8"), "/grafici.js": ("grafici.js", "text/javascript; charset=utf-8"), "/shell.js": ("shell.js", "text/javascript; charset=utf-8"), "/i18n.js": ("i18n.js", "text/javascript; charset=utf-8"),
            "/analisi": ("analisi.html", html), "/analisi.js": ("analisi.js", "text/javascript; charset=utf-8"), "/style.css": ("style.css", "text/css; charset=utf-8"),
            "/baloo2.ttf": ("../brand/font/Baloo2-Bold.ttf", "font/ttf"),
            "/segno.svg": ("../brand/logo/mono/avanzo-marchio-mono-neve.svg", "image/svg+xml"),
            "/favicon.svg": ("../brand/icone/avanzo-favicon.svg", "image/svg+xml"),
            "/logo-orizzontale.svg": ("../brand/logo/orizzontale/avanzo-orizzontale-piccolo-su-chiaro.svg", "image/svg+xml"),
            "/logo-orizzontale-negativo.svg": ("../brand/logo/orizzontale/avanzo-orizzontale-piccolo-su-scuro.svg", "image/svg+xml")}
        path = self.path.split("?")[0]  # /?check e simili: la query non cambia il file
        if path in files:
            name, ctype = files[path]
            self._send(200, (ROOT / "src" / name).read_bytes(), ctype)
        elif path == "/api":
            self._send(200, json.dumps(api()).encode())
        elif path == "/api/analisi":
            try:
                self._send(200, json.dumps(api_analisi(parse_qs(self.path.partition("?")[2]))).encode())
            except ValueError as e:  # vista o data non valide
                self._send(400, json.dumps({"errore": str(e)}).encode())
        else:
            self._send(404)

    def do_POST(self):
        if not self._locale():
            return
        try:
            ev = self._body()
            # ponytail: anche "/" — un monitor_url senza /event faceva perdere i dati in silenzio
            if self.path in ("/event", "/") and ev.get("hook_event_name") == "RateLimits":
                now = datetime.now().astimezone().isoformat()
                save(LAST, {"rate_limits": ev["rate_limits"], "ricevuto": now})
                record(ev["rate_limits"], now)
            elif self.path == "/config":
                save(CONFIG, valid(ev))
            else:
                return self._send(404)
            self._send(204)
        except Exception as e:
            self._send(400, json.dumps({"errore": str(e)}).encode())

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8766)
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()
    url = f"http://127.0.0.1:{args.port}/"
    # Su Windows SO_REUSEADDR lascia aprire più server sulla stessa porta:
    # ogni avvio ne aggiungeva uno e le richieste finivano a caso su copie vecchie.
    ThreadingHTTPServer.allow_reuse_address = False
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError:  # già in esecuzione: apri quello
        if not args.no_browser:
            webbrowser.open(url)
        raise SystemExit
    print("Avanzo su", url)
    if not args.no_browser:
        webbrowser.open(url)
    srv.serve_forever()
