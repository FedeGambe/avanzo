// Previsioni oneste: orari arrotondati ai 5 minuti e percentuali intere, sempre con "verso"/"circa".
const r5 = iso => { const t = new Date(iso); t.setMinutes(Math.round(t.getMinutes() / 5) * 5, 0, 0); return t; };
const verso = iso => hhmm(r5(iso)), versoGiorno = iso => when(r5(iso));
// Un solo modello di colore per ogni ritmo: dove arrivi al reset se tieni quel ritmo per le ore di lavoro rimaste.
// fino a 100% in linea, fino a 110% attenzione (sforamento piccolo), oltre rosso.
const stateAt = p => p <= 100 ? "ok" : p <= 110 ? "warn" : "bad";
const weekState = (w, rate) => stateAt(w.pct + rate * w.ore_lavoro_rimaste);
// Verdetto della settimana condiviso da sezione, intestazione e grafico. "In recupero": la media della settimana
// sfora ma al ritmo di oggi arrivi al reset in linea — l'utente sta già facendo la cosa giusta, la pagina lo dice.
function weekView(w) {
  const oggi = w.ritmo_oggi, today = oggi == null ? null : Math.round(w.pct + oggi * w.ore_lavoro_rimaste);
  if (!w.esaurito_il) return { cls: "ok", recover: false, today, short: "Settimana in linea" };
  const recover = today != null && today <= 100;
  return { cls: recover ? "warn" : stateAt(w.previsto_al_reset), recover, today,
    short: recover ? "Settimana: in recupero" : `Settimana: finisce verso ${versoGiorno(w.esaurito_il)}` };
}
// "il 46%" ma "l'88%", "l'11%", "l'1%": articolo davanti ai numeri che iniziano per vocale
const ilPc = n => `${n === 1 || n === 11 || String(n)[0] === "8" ? "l'" : "il "}${n}%`;
const punti = v => `${f1(v)} ${Math.abs(v - 1) < .05 ? "punto" : "punti"}`;
// reset/len: la barra grigia segna dove saresti a orologio (uso lineare sull'intera finestra, ore di lavoro ignorate)
const meter = (p, state, reset, len) => {
  const m = `<div class="meter${state && state !== "ok" ? " " + state : ""}"><i style="width:${Math.min(100, p)}%"></i></div>`;
  if (!reset) return m;
  const at = Math.max(0, Math.min(100, 100 - (T(reset) - Date.now()) / len * 100));
  return `<div class="mk">${m}<b style="left:${at}%" title="Uso lineare a orologio: ${Math.round(at)}%"></b></div>`;
};
let last = null, burnMode = "oggi";

// Punti bruciati nell'ultima ora, a ogni aggiornamento, contro il budget orario attuale.
function burn(d) {
  const el = $("ch-burn"), w = d.settimana, all = (w?.consumo || []).map(([t, v]) => [T(t), v]);
  if (all.length < 2) return;
  const budget = w.budget_ora, now = Date.now(), cfg = d.config, gaps = dataGaps(d.storico || [], w.reset);
  let x0, x1, ticks, days = [], fmt;
  if (burnMode === "oggi") {
    const m0 = new Date().setHours(0, 0, 0, 0), fasce = cfg.fasce.map(([a, b]) => [m0 + min(a) * 6e4, m0 + min(b) * 6e4]);
    const firstToday = all.find(p => p[0] >= m0 && p[1] > 0)?.[0] ?? now; // primo consumo di oggi, non la griglia notturna
    x0 = Math.min(firstToday, fasce[0][0]) - 18e5; x1 = Math.max(now, fasce.at(-1)[1]) + 18e5;
    const h0 = Math.ceil(x0 / 36e5) * 36e5;
    ticks = Array.from({ length: Math.floor((x1 - h0) / 36e5) + 1 }, (_, i) => h0 + i * 36e5).map(t => [t, hhmm(t)]);
    fmt = hhmm;
  } else {
    x1 = now; x0 = Math.max(T(w.reset) - 7 * 864e5, all[0][0] - 18e5);
    const m0 = new Date(x0).setHours(0, 0, 0, 0), mids = Array.from({ length: 9 }, (_, i) => m0 + i * 864e5);
    ticks = mids.map(t => t + 432e5).filter(t => t > x0 && t < x1).map(t => [t, day(t)]);
    days = mids.filter(t => t > x0 && t < x1);
    fmt = t => new Date(t).toLocaleString("it", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  const pts = all.filter(p => p[0] >= x0 && p[0] <= x1), cur = all.at(-1)[1];
  lines(el, { x0, x1, ticks, days, fmt, yfmt: f1, unit: "punti/h", bands: workBands(cfg, x0, x1), strip: burnMode === "oggi", gaps, compact: onlyWork.burn, perDay: burnMode !== "oggi",
    label: `Ritmo di consumo, ${burnMode === "oggi" ? "oggi" : "settimana"}: ${f1(cur)} punti nell'ultima ora, budget ${f1(budget)} punti/h`,
    ref: { v: budget, label: `budget ${f1(budget)} punti/h` },
    series: [{ cls: "consumo", name: "ultima ora (punti/h)", pts, smooth: true, area: true, overRef: true, gappy: true, fmt: v => `${f1(v)} punti/h` }] });

  // Frase: oggi = ritmo adesso e tendenza; settimana = picco e buchi. Sopra il budget è ambra: il rosso è solo per il limite che finisce.
  if (burnMode === "settimana") {
    const peak = pts.reduce((b, p) => p[1] > b[1] ? p : b, pts[0]);
    $("burn-msg").innerHTML = `Picco della settimana: <b>${f1(peak[1])} punti/h</b> (${when(peak[0])}). Budget attuale ${f1(budget)} punti/h.`
      + (gaps.length ? ` Le zone tratteggiate sono ore senza misure: il consumo c'è stato, ma non si sa quando.` : "");
    return;
  }
  const before = [...all].reverse().find(p => p[0] <= now - 18e5)?.[1];
  const trend = before == null ? "" : Math.abs(cur - before) < .5 ? ", stabile nell'ultima mezz'ora"
    : `, ${cur > before ? "in aumento" : "in calo"} nell'ultima mezz'ora (era ${f1(before)})`;
  const st = weekState(w, cur);
  const vsB = cur <= budget ? ` <b class="ok">Entro il budget di ${f1(budget)} punti/h.</b>`
    : ` <b class="${st}">Sopra il budget di ${f1(cur - budget)} punti/h${st === "bad" ? ": a questo ritmo il limite finisce prima del reset" : ""}.</b>`;
  $("burn-msg").innerHTML = `Ultima ora: <b>${punti(cur)}</b>${trend}.${vsB}`;
}
document.querySelectorAll("[data-burn]").forEach(b => b.onclick = () => {
  burnMode = b.dataset.burn;
  document.querySelectorAll("[data-burn]").forEach(x => x.setAttribute("aria-pressed", x === b));
  if (last) charts(last);
});

const onlyWork = { week: true, burn: true }; // grafico (week|sess|burn) -> asse compresso sulle sole ore di lavoro
document.querySelectorAll("[data-work]").forEach(b => b.onclick = () => {
  const k = b.dataset.work; onlyWork[k] = !onlyWork[k]; b.setAttribute("aria-pressed", onlyWork[k]); if (last) charts(last);
});

// Due passate: la prima scrive i testi (messaggi, nota) che cambiano l'altezza delle sezioni,
// la seconda misura lo spazio con i testi già al loro posto.
const charts = d => keepFocus(() => { drawCharts(d); drawCharts(d); });
function drawCharts(d) {
  // svuota tutti i grafici e misura lo spazio libero di ciascuno: la riga prende l'altezza della sezione più alta
  const els = [...document.querySelectorAll(".chart")];
  els.forEach(e => e.innerHTML = "");
  els.forEach(e => e._avail = e.clientHeight);
  const w = d.settimana, s = d.sessione, st = d.storico || [], cfg = d.config;
  const same = (r, reset) => Math.abs(T(r.resetsAt) - T(reset)) < 3600e3;
  if (w) {
    const x1 = T(w.reset), x0 = x1 - 7 * 864e5;
    const reale = st.filter(r => r.kind === "seven_day" && same(r, w.reset)).map(r => [T(r.t), r.pct]);
    const wLine = reale.length ? [...reale, [Date.now(), reale.at(-1)[1]]] : reale;
    // ponytail: giorni da 24h, l'ora legale sposta l'etichetta di un'ora
    const m0 = new Date(x0).setHours(0, 0, 0, 0);
    const mids = Array.from({ length: 9 }, (_, i) => m0 + i * 864e5);
    lines($("ch-week"), {
      x0, x1, fmt: t => new Date(t).toLocaleString("it", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
      ticks: mids.map(t => t + 432e5).filter(t => t > x0 && t < x1).map(t => [t, day(t)]),
      days: mids.filter(t => t > x0 && t < x1), bands: workBands(cfg, x0, x1), strip: true, compact: onlyWork.week, perDay: true, gaps: dataGaps(st, w.reset), // buchi: solo campitura a righe, la linea li attraversa
      marks: w.esaurito_il ? [{ t: T(w.esaurito_il), v: 100, cls: weekView(w).cls, label: `${weekView(w).recover ? "con la media della settimana: " : ""}finisce verso ${versoGiorno(w.esaurito_il)}` }] : [],
      label: `Settimana: usato ${pc(w.pct)}, ${w.esaurito_il ? `a questo ritmo finisce verso ${versoGiorno(w.esaurito_il)}` : `al reset circa ${Math.round(w.previsto_al_reset)}%`}`,
      series: [
        { cls: "budget", name: "budget fino al reset", pts: w.curva.map(c => [T(c[0]), c[2]]), fmt: v => `circa ${Math.round(v)}%` },
        { cls: "proiez", name: "proiezione", pts: w.curva.map(c => [T(c[0]), c[1]]), fmt: v => `circa ${Math.round(v)}%` },
        { cls: "reale", name: "reale", pts: wLine, dots: reale, smooth: true }, // linea continua e smussata su tutti i punti, senza buchi
      ],
    });
  }
  if (s) {
    const x1 = T(s.reset), x0 = x1 - 5 * 36e5;
    const reale = st.filter(r => r.kind === "five_hour" && same(r, s.reset)).map(r => [T(r.t), r.pct]);
    const now = Date.now(), lastPt = [now, reale.at(-1)?.[1] ?? s.pct];
    // la proiezione parte da adesso al valore attuale e si ferma dove tocca il 100%: oltre il tetto la retta non esiste
    // la curva sale solo dentro le fasce di lavoro (piatta fuori); il taglio al 100% resta
    const hit = s.esaurito_il && T(s.esaurito_il);
    const proj = [[now, s.pct], ...s.curva.map(c => [T(c[0]), c[1]]).filter(p => p[0] > now && (!hit || p[0] < hit)), ...(hit ? [[hit, 100]] : [[x1, s.al_reset]])];
    lines($("ch-sess"), {
      x0, x1, fmt: hhmm, bands: workBands(cfg, x0, x1), strip: true, compact: onlyWork.sess,
      ticks: Array.from({ length: 6 }, (_, i) => x0 + i * 36e5).map(t => [t, hhmm(t)]),
      marks: s.esaurito_il ? [{ t: T(s.esaurito_il), v: 100, cls: "bad", label: `finisce verso le ${verso(s.esaurito_il)}` }] : [],
      label: `Sessione 5h: usato ${pc(s.pct)}, ${s.esaurito_il ? `a questo ritmo finisce verso le ${verso(s.esaurito_il)}` : `al reset circa ${Math.round(s.al_reset)}%`}`,
      series: [
        { cls: "proiez", name: "proiezione", pts: proj, fmt: v => `circa ${Math.round(v)}%` },
        { cls: "reale", name: "reale", pts: reale.length ? [...reale, lastPt] : reale, dots: reale, gappy: true },
      ],
    });
  }
  burn(d);
}

function freshness(iso) {
  if (!iso) return;
  const m = Math.round((Date.now() - T(iso)) / 6e4);
  const ago = m < 1 ? "adesso" : m < 60 ? `${m} min fa` : m < 1440 ? `${Math.round(m / 60)} h fa` : `${Math.round(m / 1440)} giorni fa`;
  const inWork = last && workBands(last.config, Date.now() - 1, Date.now() + 1).length > 0;
  $("fresh").innerHTML = m > 120
    ? `<span class="bad">Ultimo dato ${ago} (${when(iso)}): il mod non sta inviando. Controlla che il plugin tempo sia installato e attivo.</span>`
    : m > 30 && inWork ? `<span class="warn">Ultimo dato ${ago}: se usi Claude Code altrove i valori sono indietro</span>`
    : `Ultimo dato ${ago}`;
}

// Minuti dalla mezzanotte di oggi (0 se l'istante è di ieri).
const minToday = iso => { const t = new Date(iso), m0 = new Date(t).setHours(0, 0, 0, 0); return t.toDateString() === new Date().toDateString() ? (t - m0) / 6e4 : 0; };
const fmtMin = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
const dur = m => m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, "0")} min` : `${Math.round(m)} min`;
const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };

function timeline(cfg, piano, reali) {
  const real = reali.map(iso => { const s = minToday(iso); return [s, s + 300]; });
  const a = Math.min(min(piano.ping), min(cfg.fasce[0][0]), ...real.map(r => r[0])) - 30;
  const b = Math.min(1440, Math.max(min(piano.finestre.at(-1).fine), ...real.map(r => r[1])) + 30);
  const P = m => (m - a) / (b - a) * 100;
  const pos = (s, e) => `left:${P(s)}%;width:${P(Math.min(e, b)) - P(s)}%`;
  const work = (s, e) => cfg.fasce.reduce((t, [fs, fe]) => t + Math.max(0, Math.min(e, min(fe)) - Math.max(s, min(fs))), 0);
  const blk = (cls, i, s, e, tipHtml, text) => `<div class="blk ${cls}" tabindex="0" role="img" aria-label="${plain(tipHtml)}" data-k="tl:${cls}:${i}" style="${pos(s, e)}" data-tip="${tipHtml}">${text}</div>`;
  $("tl").innerHTML =
    cfg.fasce.map(([s, e], i) => `<div class="work" tabindex="0" role="img" aria-label="Orario di lavoro ${s}–${e}" data-k="tl:work:${i}" style="${pos(min(s), min(e))}" data-tip="<b>Orario di lavoro</b><br>${s}–${e}"></div>`).join("") +
    real.map(([s, e], i) => blk("real", i, s, e, `<b>Finestra reale di oggi</b><br>${fmtMin(s)}–${fmtMin(e)} (circa)<br>${f1(work(s, e) / 60)} h in orario di lavoro`, `${fmtMin(s)}–${fmtMin(e)} reale`)).join("") +
    piano.finestre.map((w, i) => blk("win", i, min(w.inizio), min(w.fine), `<b>Finestra consigliata</b><br>${w.inizio}–${w.fine}<br>${f1(w.lavoro_min / 60)} h in orario di lavoro`, `${w.inizio}–${w.fine} · ${f1(w.lavoro_min / 60)} h`)).join("");
  const nm = nowMin();
  if (nm > a && nm < b) $("tl").insertAdjacentHTML("beforeend", `<div class="now" style="left:${P(nm)}%"><span>adesso</span></div>`);
  // testo dei blocchi nascosto quando non entra: resta nel tooltip
  $("tl").querySelectorAll(".blk").forEach(el => el.classList.toggle("tight", el.scrollWidth > el.clientWidth + 1));
  // ore nello stesso formato dei grafici, diradate per stare ad almeno 48px
  const h0 = Math.ceil(a / 60), h1 = Math.floor(b / 60), every = Math.ceil(48 / Math.max(1, $("hours").clientWidth * 60 / (b - a)));
  $("hours").innerHTML = Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i).filter(h => h % every === 0)
    .map(h => `<span style="left:${P(h * 60)}%">${fmtMin(h * 60)}</span>`).join("");
}

// Widget di stato in cima: ognuno risponde a una domanda. Il colore è lo stato (ok/warn/bad); senza stato il widget è neutro.
// Sparkline: linea dell'ultimo tratto (con il budget a puntini) o barre dei giorni (l'ultima, oggi, in arancio).
function spark(pts, x0, x1, ref) {
  if (pts.length < 2) return "";
  const W = 70, H = 28, max = Math.max(...pts.map(p => p[1]), ref ?? 0, 1e-9) * 1.1, Y = v => (H - v / max * H).toFixed(1);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">${ref != null ? `<line x1="0" x2="${W}" y1="${Y(ref)}" y2="${Y(ref)}"/>` : ""}`
    + `<polyline points="${pts.map(([t, v]) => `${((t - x0) / (x1 - x0) * W).toFixed(1)},${Y(v)}`).join(" ")}"/></svg>`;
}
function barSpark(vals) {
  if (vals.length < 2) return "";
  const W = 70, H = 28, max = Math.max(...vals, 1e-9), bw = W / vals.length;
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">${vals.map((v, i) => { const h = Math.max(1.5, v / max * H);
    return `<rect${i === vals.length - 1 ? ' class="oggi"' : ""} x="${(i * bw + 1).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5"/>`; }).join("")}</svg>`;
}
const wv = val => `<div class="wv${plain(val).length > 8 ? " m" : ""}">${val}</div>`;
const wd = (lab, val, sub, extra = "", bar = "") => `<div class="wd" role="group" aria-label="${esc(plain(`${lab}: ${val}. ${sub}`))}">${extra}<h3>${lab}</h3>${wv(val)}${bar}<p>${sub}</p></div>`;
// widget doppio: due mezzi affiancati, ognuno con la sua domanda
const wd2 = (a, b) => `<div class="wd due" role="group" aria-label="${esc(plain(`${a[0]}: ${a[1]}. ${a[2]}. ${b[0]}: ${b[1]}. ${b[2]}`))}">${[a, b].map(([lab, val, sub]) => `<div class="mezzo"><h3>${lab}</h3>${wv(val)}<p>${sub}</p></div>`).join("")}</div>`;

function widgets(d) {
  const w = d.settimana, s = d.sessione, tok = d.token || {}, now = Date.now(), out = [];
  // l'uso si legge dalle tacche (colorate dallo stato, come i verdetti sotto); il resto del widget è neutro
  if (w) out.push(wd("Settimana", `<span>${Math.round(w.pct)}%<small> usato</small></span>`, `reset ${when(w.reset)}`, "", meter(w.pct, weekView(w).recover ? "" : weekView(w).cls, w.reset, 6048e5)));
  if (s) out.push(wd("Sessione 5h", `<span>${Math.round(s.pct)}%<small> usato</small></span>`, `reset ${hhmm(s.reset)}, tra ${dur(Math.max(0, (T(s.reset) - now) / 6e4))}`, "", meter(s.pct, s.esaurito_il && "bad", s.reset, 18e6)));
  // ritmo adesso: punti/h dell'ultima ora contro il budget orario, con la tendenza dell'ultima mezz'ora
  const all = (w?.consumo || []).map(([t, v]) => [T(t), v]);
  if (w && all.length >= 2) {
    const cur = all.at(-1)[1], b = w.budget_ora, before = [...all].reverse().find(p => p[0] <= now - 18e5)?.[1];
    const trend = before == null ? "" : Math.abs(cur - before) < .5 ? "stabile" : cur > before ? "in aumento" : "in calo";
    const arrow = trend === "stabile" ? "→" : trend === "in aumento" ? "↑" : trend === "in calo" ? "↓" : "";
    out.push(wd("Ritmo adesso", `${arrow ? `<span aria-hidden="true">${arrow}</span>` : ""}<span>${f1(cur)}<small> punti/h</small></span>`,
      `${cur <= b ? "entro" : "sopra"} il budget di ${f1(b)}${trend ? ` · ${trend}` : ""}`, spark(all.filter(p => p[0] >= now - 3 * 36e5), now - 3 * 36e5, now, b)));
  } else out.push(wd("Ritmo adesso", "–", "servono almeno due misure"));
  // quando finisce: il primo limite che finisce prima del reset (sessione o settimana), altrimenti "in linea"; accanto, la prossima mossa
  const fin = [];
  if (s?.esaurito_il) fin.push({ iso: s.esaurito_il, val: verso(s.esaurito_il), sub: `sessione, prima del reset delle ${hhmm(s.reset)}<br>al reset circa ${Math.round(s.al_reset)}%` });
  if (w?.esaurito_il) { const v = weekView(w); fin.push({ iso: w.esaurito_il, val: versoGiorno(w.esaurito_il), sub: v.recover ? `settimana con la media; al ritmo di oggi arrivi al reset con circa ${ilPc(v.today)}` : "settimana, a questo ritmo" }) }
  fin.sort((a, b) => T(a.iso) - T(b.iso));
  const ns = nextStep(d);
  out.push(wd2(["Finisce verso", fin[0]?.val ?? (s || w ? "In linea" : "–"), fin[0]?.sub ?? (s || w ? `al reset circa ${w ? Math.round(w.previsto_al_reset) + "% settimana" : ""}${w && s ? ", " : ""}${s ? Math.round(s.al_reset) + "% sessione" : ""}` : "nessun dato")], ["Prossima mossa", ns.at, ns.txt]));
  out.push(wd("Token oggi", `<span>${tok.oggi ? tk(tok.oggi.totale) : "–"}</span>`,
    `${tok.settimana ? `${tk(tok.settimana.totale)} dal reset · ` : ""}<a href="/analisi#token" data-k="wd:analisi">Analisi</a>`, barSpark((tok.giornaliero || []).slice(-7).map(r => r.totale))));
  $("widgets").innerHTML = out.join("");
}
// Verdetto in due righe: la prima risponde a "ci sto dentro?", la seconda dice cosa fare.
// L'icona del livello sta davanti alla prima riga; livello() la riempie dopo che il testo è stato scritto.
const verdict = (cls, head, rest, id) => `<b class="${cls}"><span class="livello" id="${id}"></span>${head}</b>${rest}`;

function week(d) {
  const w = d.settimana;
  if (!w) return;
  const v = weekView(w), st = v.cls;
  const avg = `media della settimana ${f1(w.ritmo_ora)} punti/h, budget ${f1(w.budget_ora)}`;
  const cap = ` Per arrivare al reset resta sotto il ${Math.floor(w.a_fine_oggi_max)}% a fine giornata.`;
  $("week-meta").textContent = `reset ${when(w.reset)}`;
  setLive("week-msg", !w.esaurito_il
    ? verdict("ok", `A questo ritmo arrivi al reset con circa ${ilPc(Math.round(w.previsto_al_reset))}.`, ` Ore di lavoro: ${w.ore_lavoro_fatte} fatte, ${w.ore_lavoro_rimaste} rimaste.`, "lv-week")
    : v.recover
    ? verdict("warn", `In recupero: al ritmo di oggi arrivi al reset con circa ${ilPc(v.today)}.`, ` Con la ${avg}, il limite finirebbe verso ${versoGiorno(w.esaurito_il)}.${cap}`, "lv-week")
    : verdict(st, `A questo ritmo il limite finisce verso ${versoGiorno(w.esaurito_il)}.`, ` In base alla ${avg}.${cap}`, "lv-week"));
  livello($("lv-week"), w.pct, st);
}

function session(d) {
  const s = d.sessione;
  if (!s) return;
  const left = Math.max(0, Math.round((T(s.reset) - Date.now()) / 6e4));
  $("sess-meta").textContent = `reset ${hhmm(s.reset)} · tra ${left >= 60 ? `${Math.floor(left / 60)} h ${left % 60} min` : `${left} min`}`;
  // ritmo massimo per arrivare al reset senza finire: punti rimasti diviso ore rimaste
  const maxRate = left > 0 ? Math.max(0, 100 - s.pct) / (left / 60) : 0;
  setLive("sess-msg", s.esaurito_il
    ? verdict("bad", `A questo ritmo finisce verso le ${verso(s.esaurito_il)}, prima del reset.`, ` Per arrivare alle ${hhmm(s.reset)} resta sotto ${f1(maxRate)} punti/h, oppure fermati: alle ${hhmm(s.reset)} riparte da zero.`, "lv-sess")
    : verdict("ok", `A questo ritmo arrivi al reset con circa ${ilPc(Math.round(s.al_reset))}.`, ` Alle ${hhmm(s.reset)} riparte da zero.`, "lv-sess"));
  livello($("lv-sess"), s.pct, s.esaurito_il ? "bad" : "ok");
}

// Prossima cosa da fare. Prima della giornata: il ping. Dopo: la sessione in corso riparte al suo reset
// (le finestre reali possono essere sfalsate dal piano); senza sessione aperta: la prossima finestra consigliata.
function nextStep(d) {
  const nm = nowMin(), reali = d.finestre_oggi || [], s = d.sessione, piano = d.piano;
  if (!reali.length && nm < min(piano.ping)) return { at: piano.ping, txt: `ping consigliato · tra ${dur(min(piano.ping) - nm)}`, short: `ping ${piano.ping}` };
  if (s && T(s.reset) > Date.now()) {
    const r = hhmm(s.reset), m = (T(s.reset) - Date.now()) / 6e4;
    return { at: r, txt: `la sessione riparte da zero · tra ${dur(m)}`, short: `riparte alle ${r}` };
  }
  const next = piano.finestre.find(f => min(f.inizio) > nm);
  return next ? { at: next.inizio, txt: `prossima finestra consigliata · tra ${dur(min(next.inizio) - nm)}`, short: `prossima finestra ${next.inizio}` }
    : { at: "–", txt: "nessun'altra finestra consigliata oggi", short: "" };
}

function render(d) {
  const { config: cfg, piano } = d, reali = d.finestre_oggi || [];
  keepFocus(() => {
    widgets(d);
    $("ping-txt").innerHTML = `ping consigliato <b>${piano.ping}</b>`;
    $("plan-meta").textContent = `Con il ping ${piano.finestre.length} finestre da 5h cadono in orario di lavoro, senza solo ${piano.finestre_senza_ping}`;
    const diff = reali.length ? Math.round(minToday(reali[0]) - min(piano.ping)) : 0;
    $("real-txt").innerHTML = reali.length
      ? `prima sessione oggi <b>${hhmm(reali[0])}</b> (circa), ${diff === 0 ? "in linea col ping" : `${Math.abs(diff)} min ${diff > 0 ? "dopo il" : "prima del"} ping`}`
        + (reali.length > 1 ? ` · poi ${reali.slice(1).map(hhmm).join(", ")}` : "")
      : "nessuna sessione oggi";
    timeline(cfg, piano, reali);
    freshness(d.ricevuto);
    week(d);
    session(d);
  });
  charts(d);
}

async function load() {
  try {
    const d = await (await fetch("/api")).json();
    // nessun dato nuovo e tooltip aperto: aggiorna solo i testi, il grafico che stai leggendo resta fermo
    if (last && d.ricevuto === last.ricevuto && !tip.hidden) { freshness(d.ricevuto); return; }
    render(last = d);
  } catch { $("fresh").innerHTML = `<span class="bad">Server non raggiungibile: avvia avvia.bat.</span>`; }
}
addEventListener("resize", () => { if (last) { timeline(last.config, last.piano, last.finestre_oggi || []); charts(last); } });
load();
setInterval(load, 60000);
