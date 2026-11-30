"""
Logica del monitor: orario del "ping" per allineare le finestre da 5h
all'orario di lavoro, e previsione del limite settimanale sui giorni lavorativi.

Tutto in minuti dalla mezzanotte per il piano giornaliero, datetime aware per
la previsione. Self-check: python src/plan.py
"""

from __future__ import annotations

from datetime import datetime, timedelta

WINDOW = 5 * 60  # finestra di sessione, minuti
WEEK = timedelta(days=7)


def hm(s: str) -> int:
    h, m = s.split(":")
    return int(h) * 60 + int(m)


def fmt(m: int) -> str:
    return f"{m // 60:02d}:{m % 60:02d}"


def fasce_min(cfg: dict) -> list[tuple[int, int]]:
    return sorted((hm(a), hm(b)) for a, b in cfg["fasce"])


# ---------------------------------------------------------------- piano 5h --
def overlap(fasce, a: int, b: int) -> int:
    return sum(max(0, min(b, fe) - max(a, fs)) for fs, fe in fasce)


def next_work(fasce, t: int) -> int | None:
    """Primo minuto di lavoro >= t (quando apri la finestra successiva)."""
    for fs, fe in fasce:
        if t < fe:
            return max(t, fs)
    return None


def simulate(fasce, ping: int) -> list[dict]:
    """
    Finestre della giornata se fai il primo messaggio a `ping` e poi lavori
    di continuo: ogni finestra riparte al primo messaggio dopo il reset.
    """
    out, t = [], ping
    while t is not None:
        work = overlap(fasce, t, t + WINDOW)
        if work:
            out.append({"inizio": fmt(t), "fine": fmt(t + WINDOW), "lavoro_min": work})
        t = next_work(fasce, t + WINDOW)
    return out


def best_ping(cfg: dict) -> dict:
    """
    Prova un ping ogni 15 minuti da `ping_da` all'inizio del lavoro.
    Vince chi dà più finestre in orario; a pari numero, quella più
    equilibrata (la finestra più corta è la più lunga possibile).
    """
    fasce = fasce_min(cfg)
    first = fasce[0][0]
    best = None
    for ping in range(min(hm(cfg["ping_da"]), first), first + 1, 15):
        wins = simulate(fasce, ping)
        score = (len(wins), min(w["lavoro_min"] for w in wins), ping)
        if best is None or score > best[0]:
            best = (score, ping, wins)
    _, ping, wins = best
    senza = simulate(fasce, first)
    return {"ping": fmt(ping), "finestre": wins, "finestre_senza_ping": len(senza)}


# ---------------------------------------------------------- previsione 7g --
def work_segments(cfg: dict, a: datetime, b: datetime):
    """Spezzoni di orario di lavoro dentro [a, b), in ordine."""
    fasce = fasce_min(cfg)
    day = a.replace(hour=0, minute=0, second=0, microsecond=0)
    while day < b:
        if day.weekday() in cfg["giorni"]:
            for fs, fe in fasce:
                s = max(a, day + timedelta(minutes=fs))
                e = min(b, day + timedelta(minutes=fe))
                if s < e:
                    yield s, e
        day += timedelta(days=1)


def work_minutes(cfg, a, b) -> float:
    return sum((e - s).total_seconds() / 60 for s, e in work_segments(cfg, a, b))


def after_work_minutes(cfg, a, b, minutes: float) -> datetime | None:
    """Istante in cui, da `a`, sono passati `minutes` di lavoro (None se oltre b)."""
    for s, e in work_segments(cfg, a, b):
        seg = (e - s).total_seconds() / 60
        if minutes <= seg:
            return s + timedelta(minutes=minutes)
        minutes -= seg
    return None


def forecast(cfg: dict, pct: float, resets_at: datetime, now: datetime) -> dict:
    """
    Ritmo medio della settimana = % usata / ore di lavoro già passate.
    ponytail: media dall'inizio della finestra 7g; se serve il ritmo
    "di oggi" va salvato lo storico dei campioni.
    """
    start = resets_at - WEEK
    done = work_minutes(cfg, start, now)
    left = work_minutes(cfg, now, resets_at)
    rate = pct / done if done > 0 else 0.0  # % per minuto di lavoro
    budget = (100 - pct) / left if left > 0 else 0.0

    giorni, curva, cum, bud = [], [[now.isoformat(), pct, pct]], pct, pct
    for s, e in work_segments(cfg, now, resets_at):
        mins = (e - s).total_seconds() / 60
        curva.append([s.isoformat(), round(cum, 1), round(bud, 1)])
        cum += rate * mins
        bud += budget * mins
        curva.append([e.isoformat(), round(cum, 1), round(bud, 1)])
        key = s.date().isoformat()
        if giorni and giorni[-1]["data"] == key:
            giorni[-1]["fine_giornata"] = round(cum, 1)
        else:
            giorni.append({"data": key, "fine_giornata": round(cum, 1)})

    hit = after_work_minutes(cfg, now, resets_at, (100 - pct) / rate) if rate > 0 and pct < 100 else None
    today_end = now.replace(hour=23, minute=59)
    return {
        "pct": round(pct, 1),
        "reset": resets_at.isoformat(),
        "ore_lavoro_fatte": round(done / 60, 1),
        "ore_lavoro_rimaste": round(left / 60, 1),
        "ritmo_ora": round(rate * 60, 2),           # % per ora di lavoro, finora
        "budget_ora": round(budget * 60, 2),        # % per ora per arrivare a 100 giusto al reset
        "a_fine_oggi_max": round(min(100, pct + budget * work_minutes(cfg, now, today_end)), 1),
        "previsto_al_reset": round(pct + rate * left, 1),
        "esaurito_il": hit.isoformat() if hit else None,
        "giorni": giorni,
        "curva": curva,  # [t, proiezione al ritmo attuale, budget per arrivare a 100 al reset]
    }


def rate_today(cfg: dict, storico: list[dict], pct: float, resets_at: datetime, now: datetime) -> float | None:
    """
    % per ora di lavoro da oggi: dal primo campione di oggi della stessa
    settimana (stesso reset) ad adesso. None se meno di 15 minuti di lavoro.
    """
    for s in storico:
        t = datetime.fromisoformat(s["t"])
        same_week = abs((datetime.fromisoformat(s["resetsAt"]) - resets_at).total_seconds()) < 3600
        if s["kind"] == "seven_day" and same_week and t.date() == now.date():
            mins = work_minutes(cfg, t, now)
            return round((pct - s["pct"]) / mins * 60, 2) if mins >= 15 else None
    return None


def forecast_5h(cfg: dict, pct: float, resets_at: datetime, now: datetime) -> dict:
    """
    Finestra in corso: a questo ritmo arrivi al reset o finisci prima?
    Ritmo e proiezione contano solo l'orario di lavoro: fuori fascia la curva è piatta.
    ponytail: se finora hai usato solo fuori fascia (done = 0) il ritmo è a orologio.
    """
    start = resets_at - timedelta(minutes=WINDOW)
    done = work_minutes(cfg, start, now) or (now - start).total_seconds() / 60
    rate = pct / done if done > 0 else 0.0  # % per minuto di lavoro
    hit = after_work_minutes(cfg, now, resets_at, (100 - pct) / rate) if rate > 0 and pct < 100 else None
    curva, cum = [[now.isoformat(), pct]], pct
    for s, e in work_segments(cfg, now, resets_at):
        curva.append([s.isoformat(), round(cum, 1)])
        cum += rate * (e - s).total_seconds() / 60
        curva.append([e.isoformat(), round(cum, 1)])
    return {
        "pct": round(pct, 1),
        "reset": resets_at.isoformat(),
        "esaurito_il": hit.isoformat() if hit else None,
        "al_reset": round(pct + rate * work_minutes(cfg, now, resets_at), 1),
        "curva": curva,  # [t, proiezione]: sale solo dentro le fasce di lavoro
    }


def burn_series(storico: list[dict], resets_at: datetime, now: datetime, window: int = 60, gap_h: int = 6) -> list[list]:
    """
    Ritmo di consumo della settimana in corso: punti saliti negli ultimi `window` minuti,
    espressi in punti/ora, calcolato a ogni campione e ogni 10 minuti.
    Un salto dopo un buco di più di `gap_h` ore non conta: non si sa quando è avvenuto.
    ponytail: l'API dà percentuali intere, il ritmo va a scatti di 1 punto/finestra.
    """
    samples = [(datetime.fromisoformat(s["t"]), s["pct"]) for s in storico if s["kind"] == "seven_day"
               and abs((datetime.fromisoformat(s["resetsAt"]) - resets_at).total_seconds()) < 3600]
    if not samples:
        return []
    inc = [(t, p - p0) for (t0, p0), (t, p) in zip(samples, samples[1:])  # (istante, punti saliti)
           if p > p0 and (t - t0).total_seconds() < gap_h * 3600]
    w, first = timedelta(minutes=window), samples[0][0]
    # ogni campione + griglia ogni 10 minuti solo dove non arrivano dati da 15 minuti (fa scendere
    # la linea quando sei fermo; tra due dati ravvicinati creerebbe gradini) + adesso
    quiet = lambda g: not any(timedelta(0) <= g - t < timedelta(minutes=15) for t, _ in samples)
    grid = (first + timedelta(minutes=10 * k) for k in range(int((now - first).total_seconds() // 600) + 1))
    times = sorted({*(t for t, _ in samples), *filter(quiet, grid), *([now] if quiet(now) else [])})
    # ponytail: O(punti × aumenti), ~1000 × poche centinaia a settimana; bisezione se rallenta
    return [[t.isoformat(), round(sum(d for ti, d in inc if t - w < ti <= t) * 60 / window, 2)] for t in times if t <= now]


def windows_today(storico: list[dict], now: datetime) -> list[str]:
    """
    Inizio effettivo (ISO) delle finestre 5h usate oggi: resetsAt - 5h.
    ponytail: il reset è arrotondato da Anthropic, l'inizio è approssimato.
    """
    out: list[datetime] = []
    for s in storico:
        if s["kind"] != "five_hour" or datetime.fromisoformat(s["t"]).astimezone(now.tzinfo).date() != now.date():
            continue
        start = (datetime.fromisoformat(s["resetsAt"]) - timedelta(minutes=WINDOW)).astimezone(now.tzinfo)
        if not out or abs((start - out[-1]).total_seconds()) >= 3600:
            out.append(start)
    return [s.isoformat() for s in out]


def daily_usage(storico: list[dict], kind: str = "seven_day") -> list[dict]:
    """
    Punti % consumati per giorno: somma degli aumenti tra campioni consecutivi.
    Se la finestra è ripartita (resetsAt diverso) conta il pct dal reset.
    Il primo campione non conta: non si sa da quando era salito. Per lo stesso motivo
    non conta un salto tra campioni di giorni diversi (buco nei dati, es. server spento):
    attribuirlo al giorno dopo gonfiava il ritmo di quel giorno.
    """
    out, prev = {}, None
    for s in storico:
        if s["kind"] != kind:
            continue
        if prev:
            same = abs((datetime.fromisoformat(s["resetsAt"]) - datetime.fromisoformat(prev["resetsAt"])).total_seconds()) < 3600
            if same and s["t"][:10] != prev["t"][:10]:
                prev = s
                continue
            d = s["pct"] - prev["pct"] if same else s["pct"]
            if d > 0:
                out[s["t"][:10]] = out.get(s["t"][:10], 0) + d
        prev = s
    return [{"data": k, "punti": round(v, 1)} for k, v in sorted(out.items())]


if __name__ == "__main__":
    cfg = {"giorni": [0, 1, 2, 3, 4], "fasce": [["08:30", "13:00"], ["14:30", "17:30"]], "ping_da": "05:00"}
    p = best_ping(cfg)
    assert len(p["finestre"]) == 3 and p["finestre_senza_ping"] == 2, p
    assert overlap(fasce_min(cfg), hm("06:00"), hm("11:00")) == 150

    # Settimana lun 00:00 -> lun 00:00, adesso mercoledì 12:00: 2 giorni pieni + 3.5h fatti
    tz = datetime.now().astimezone().tzinfo
    reset = datetime(2026, 11, 30, 0, 0, tzinfo=tz)       # lunedì
    now = datetime(2026, 11, 25, 12, 0, tzinfo=tz)        # mercoledì
    f = forecast(cfg, 40.0, reset, now)
    assert f["ore_lavoro_fatte"] == 18.5, f               # 7.5 + 7.5 + 3.5
    assert f["ore_lavoro_rimaste"] == 19.0, f             # 1 + 3 + 7.5 + 7.5
    assert f["previsto_al_reset"] > 80 and f["esaurito_il"] is None, f

    # Oggi alle 9:00 era al 34%, ora (12:00) al 40%: 6 punti in 3 ore di lavoro
    st = [{"t": "2026-11-24T10:00:00+01:00", "kind": "seven_day", "pct": 10, "resetsAt": reset.isoformat()},
          {"t": "2026-11-25T09:00:00+01:00", "kind": "seven_day", "pct": 34, "resetsAt": reset.isoformat()}]
    assert rate_today(cfg, st, 40.0, reset, now.replace(tzinfo=None).astimezone()) == 2.0
    assert f["curva"][-1][2] == 100.0, f["curva"][-1]   # il budget arriva a 100 al reset

    # sessione 12:00-17:00, adesso 13:30 al 30%: lavorato 12-13 = 60 min (0.5%/min), restano 14:30-17:00 = 150 min
    f5 = forecast_5h(cfg, 30.0, datetime(2026, 11, 25, 17, 0, tzinfo=tz), datetime(2026, 11, 25, 13, 30, tzinfo=tz))
    assert f5["al_reset"] == 105.0 and f5["esaurito_il"].startswith("2026-11-25T16:50"), f5
    # fuori fascia (sera) la curva è piatta
    fn = forecast_5h(cfg, 30.0, datetime(2026, 11, 25, 23, 0, tzinfo=tz), datetime(2026, 11, 25, 20, 0, tzinfo=tz))
    assert fn["al_reset"] == 30.0 and fn["esaurito_il"] is None, fn

    r = "2026-11-30T00:00:00+01:00"
    st = [{"t": "2026-11-24T10:00:00+01:00", "kind": "seven_day", "pct": 10, "resetsAt": r},
          {"t": "2026-11-24T12:00:00+01:00", "kind": "seven_day", "pct": 15, "resetsAt": r},
          {"t": "2026-11-25T09:00:00+01:00", "kind": "five_hour", "pct": 50, "resetsAt": r},
          {"t": "2026-11-25T09:00:00+01:00", "kind": "seven_day", "pct": 20, "resetsAt": r},
          {"t": "2026-11-25T11:00:00+01:00", "kind": "seven_day", "pct": 24, "resetsAt": r},
          {"t": "2026-11-30T09:00:00+01:00", "kind": "seven_day", "pct": 3, "resetsAt": "2026-12-07T00:00:00+01:00"}]
    # 24->25: salto di 5 a cavallo della notte, non attribuibile; il 25 conta solo 20->24
    assert daily_usage(st) == [{"data": "2026-11-24", "punti": 5}, {"data": "2026-11-25", "punti": 4},
                               {"data": "2026-11-30", "punti": 3}], daily_usage(st)
    st = [{"t": "2026-11-25T08:45:00+01:00", "kind": "five_hour", "pct": 8, "resetsAt": "2026-11-25T09:00:00.000Z"},
          {"t": "2026-11-25T09:30:00+01:00", "kind": "five_hour", "pct": 20, "resetsAt": "2026-11-25T09:00:00.000Z"},
          {"t": "2026-11-25T11:00:00+01:00", "kind": "five_hour", "pct": 5, "resetsAt": "2026-11-25T15:10:00.000Z"}]
    wt = windows_today(st, datetime.fromisoformat("2026-11-25T12:00:00+01:00"))
    assert [w[11:16] for w in wt] == ["05:00", "11:10"], wt
    # 08:00 al 40 (base), 09:00 +2, 09:30 +1, poi fermo; il salto dopo il buco notturno non conta
    st = [{"t": "2026-11-25T18:00:00+01:00", "kind": "seven_day", "pct": 30, "resetsAt": r},
          {"t": "2026-11-26T08:00:00+01:00", "kind": "seven_day", "pct": 40, "resetsAt": r},
          {"t": "2026-11-26T09:00:00+01:00", "kind": "seven_day", "pct": 42, "resetsAt": r},
          {"t": "2026-11-26T09:30:00+01:00", "kind": "seven_day", "pct": 43, "resetsAt": r}]
    b = dict(burn_series(st, datetime.fromisoformat(r), datetime.fromisoformat("2026-11-26T11:00:00+01:00")))
    assert b["2026-11-26T08:00:00+01:00"] == 0, b             # 30->40 dopo 14h di buco: ignorato
    assert b["2026-11-26T09:30:00+01:00"] == 3, b             # 2 + 1 nell'ultima ora
    assert b["2026-11-26T10:00:00+01:00"] == 1, b             # il +2 delle 9:00 è uscito dalla finestra
    assert b["2026-11-26T11:00:00+01:00"] == 0, b             # fermo da più di un'ora
    print("ok", p["ping"], p["finestre"])
