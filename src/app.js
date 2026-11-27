const $ = id => document.getElementById(id);
const min = s => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const hhmm = iso => new Date(iso).toLocaleTimeString("it", { hour: "2-digit", minute: "2-digit" });
const when = iso => new Date(iso).toLocaleString("it", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const T = iso => new Date(iso).getTime();
const day = t => new Date(t).toLocaleDateString("it", { weekday: "short", day: "numeric" });
const tk = n => new Intl.NumberFormat("it", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const pc = v => `${(+v).toLocaleString("it", { maximumFractionDigits: 1 })}%`;
const f1 = v => (+v).toLocaleString("it", { maximumFractionDigits: 1 });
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
// Testo semplice dal tooltip HTML, per aria-label e per la zona letta dallo screen reader.
const plain = html => html.replace(/<br>/g, ". ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").replace(/\s+\./g, ".").trim();
// "il 46%" ma "l'88%", "l'11%", "l'1%": articolo davanti ai numeri che iniziano per vocale
const ilPc = n => `${n === 1 || n === 11 || String(n)[0] === "8" ? "l'" : "il "}${n}%`;
const punti = v => `${f1(v)} ${Math.abs(v - 1) < .05 ? "punto" : "punti"}`;
const nice = x => { const p = 10 ** Math.floor(Math.log10(x)); return [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= x); };
const meter = (p, state) => `<div class="meter${state && state !== "ok" ? " " + state : ""}"><i style="width:${Math.min(100, p)}%"></i></div>`;
const L = 44, R = 12, TOP = 14, B = 24, MINH = 230;
// Disegna il grafico alto quanto lo spazio libero nel contenitore (el._avail, misurato in charts()):
// primo disegno, misura quanto occupano legenda e margini, poi ridisegna correggendo l'altezza.
function fitted(el, draw) {
  const avail = el._avail || 0;
  el._h = Math.max(MINH, avail - 34); draw();
  const top = el.getBoundingClientRect().top;
  const used = Math.max(...[...el.children].map(c => c.getBoundingClientRect().bottom)) - top;
  const h = el._h - (used - avail);
  if (avail && Math.abs(used - avail) > 1 && h >= MINH) { el._h = h; draw(); }
}
// Larghezza del viewBox = larghezza reale del contenitore: il testo resta a 11px a ogni dimensione.
const width = el => Math.max(320, el.clientWidth);
let last = null, histMode = "token", burnMode = "oggi";

// Tooltip unico: segue il mouse su ogni elemento con data-tip e sui grafici a linee; da tastiera compare sotto l'elemento a fuoco.
const tip = $("tip");
function showTip(e, html) {
  tip.innerHTML = html; tip.hidden = false;
  tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + "px";
  tip.style.top = Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 8) + "px";
}
document.addEventListener("mousemove", e => {
  const el = e.target.closest?.("[data-tip]");
  if (el) showTip(e, el.dataset.tip);
  else if (!e.target.closest?.(".hit") && document.activeElement?.dataset?.tip == null) tip.hidden = true;
});
document.addEventListener("focusin", e => {
  const el = e.target.closest?.("[data-tip]");
  if (!el) return;
  const r = el.getBoundingClientRect();
  showTip({ clientX: r.left, clientY: r.bottom - 8 }, el.dataset.tip);
});
document.addEventListener("focusout", () => { tip.hidden = true; });

// Zone aria-live: riscritte solo quando il contenuto cambia, così lo screen reader non ripete lo stesso verdetto ogni minuto.
function setLive(id, html) { const el = $(id); if (el._html !== html) { el._html = html; el.innerHTML = html; } }

// Ridisegna senza perdere il focus: ogni elemento che può averlo porta data-k, ritrovato dopo il ridisegno.
function keepFocus(fn) {
  const k = document.activeElement?.dataset?.k;
  fn();
  if (k) document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
}

// Spezzoni di orario di lavoro (ms) dentro [x0, x1]: config.giorni è 0 = lunedì.
function workBands(cfg, x0, x1) {
  const out = [];
  for (let d = new Date(x0); d.setHours(0, 0, 0, 0) < x1; d.setDate(d.getDate() + 1)) {
    if (!cfg.giorni.includes((d.getDay() + 6) % 7)) continue;
    for (const [a, b] of cfg.fasce) {
      const s = Math.max(x0, d.getTime() + min(a) * 6e4), e = Math.min(x1, d.getTime() + min(b) * 6e4);
      if (s < e) out.push([s, e]);
    }
  }
  return out;
}

// Buchi nei dati: due misure settimanali a più di un'ora di distanza con il limite salito in mezzo.
// Lì il consumo c'è stato ma non si sa quando: non va disegnato come zero.
function dataGaps(st, reset) {
  const s = st.filter(r => r.kind === "seven_day" && Math.abs(T(r.resetsAt) - T(reset)) < 3600e3);
  return s.slice(1).flatMap((r, i) => T(r.t) - T(s[i].t) > 36e5 && r.pct > s[i].pct ? [[T(s[i].t), T(r.t)]] : []);
}
const inGap = (gaps, t) => gaps.some(([a, b]) => t > a && t < b);
// Spezza una serie dove attraversa un buco: i punti dentro il buco cadono, la linea si interrompe.
function segments(pts, gaps) {
  const out = [[]];
  for (const p of pts) {
    if (inGap(gaps, p[0])) { if (out.at(-1).length) out.push([]); continue; }
    const prev = out.at(-1).at(-1);
    if (prev && gaps.some(([a, b]) => prev[0] <= a && p[0] >= b)) out.push([]);
    out.at(-1).push(p);
  }
  return out.filter(s => s.length);
}

// Self-check dei buchi: apri /?check e leggi la console ("check ok" oppure l'errore).
if (location.search === "?check") {
  const h = n => new Date(Date.UTC(2026, 10, 26, n)).toISOString(), R = h(200);
  const st = [[8, 10], [9, 11], [15, 11], [20, 14], [21, 15]].map(([t, pct]) => ({ kind: "seven_day", resetsAt: R, t: h(t), pct }));
  st.push({ kind: "five_hour", resetsAt: R, t: h(12), pct: 50 }); // altre finestre non contano
  const g = dataGaps(st, R), ok = (c, m) => { if (!c) throw new Error("check fallito: " + m); };
  ok(g.length === 1 && g[0][0] === T(h(15)) && g[0][1] === T(h(20)), "solo 15→20 è un buco (9→15 senza aumento non lo è)");
  const pts = [8, 9, 15, 17, 20, 21].map(n => [T(h(n)), n]), segs = segments(pts, g);
  ok(segs.length === 2 && segs[0].length === 3 && segs[1].length === 2, "la serie si spezza al buco e perde il punto dentro (17)");
  ok(segments(pts, []).length === 1, "senza buchi la serie resta intera");
  console.log("check ok");
}

// Valore della serie al tempo t: interpolato tra due punti, oppure il punto più vicino entro `snap` ms.
function at(pts, t, snap) {
  for (let i = 1; i < pts.length; i++) {
    const [ta, va] = pts[i - 1], [tb, vb] = pts[i];
    if (t >= ta && t <= tb) return [t, tb === ta ? vb : va + (vb - va) * (t - ta) / (tb - ta)];
  }
  const n = pts.reduce((b, p) => !b || Math.abs(p[0] - t) < Math.abs(b[0] - t) ? p : b, null);
  return n && Math.abs(n[0] - t) < snap ? n : null;
}

// Curva monotona (Fritsch-Carlson) per punti già in coordinate schermo: smussa senza
// inventare picchi o valori sotto zero tra un punto e l'altro.
function smoothPath(P) {
  const n = P.length, dx = [], m = [], t = [];
  if (n < 3) return "M" + P.map(p => p.join(",")).join("L");
  for (let i = 0; i < n - 1; i++) { dx[i] = P[i + 1][0] - P[i][0] || 1e-6; m[i] = (P[i + 1][1] - P[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++)
    t[i] = m[i - 1] * m[i] <= 0 ? 0 : 3 * (dx[i - 1] + dx[i]) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${P[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const [xa, ya] = P[i], [xb, yb] = P[i + 1], h = dx[i] / 3;
    d += `C${xa + h},${ya + t[i] * h} ${xb - h},${yb - t[i + 1] * h} ${xb},${yb}`;
  }
  return d;
}

// Grafico a linee in SVG: ore di lavoro evidenziate, crosshair, tooltip, legenda che accende/spegne le serie.
// Senza yfmt l'asse è in % con il limite al 100%; con yfmt la scala si adatta ai dati.
// ref = {v, label}: linea di riferimento (il budget). gaps: buchi tratteggiati, le serie s.gappy si interrompono.
// marks = [{t, v, label}]: punto evidenziato (quando finisce il limite). strip: ore di lavoro come striscia sull'asse.
const lines = (el, o) => fitted(el, () => drawLines(el, o));
function drawLines(el, { x0, x1, series, ticks, days = [], bands = [], fmt, yfmt = null, ref = null, gaps = [], marks = [], strip = false, label = "", unit = "" }) {
  const H = el._h;
  const W = width(el), vals = series.flatMap(s => s.pts.map(p => p[1]));
  const step = yfmt && nice(Math.max(...vals, ref?.v || 0, 1e-9) * 1.15 / 4); // 15% di margine sopra il picco
  const ymax = yfmt ? step * 4 : 105; // ponytail: oltre il 100% il limite è finito, basta vedere che lo supera
  const X = t => L + (t - x0) / (x1 - x0) * (W - L - R), Y = v => TOP + (1 - Math.min(v, ymax) / ymax) * (H - TOP - B);
  const now = Date.now(), hatch = `hatch-${el.id}`;
  let g = `<defs><pattern id="${hatch}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="hatch" x1="0" y1="0" x2="0" y2="6"/></pattern></defs>`;
  g += bands.map(([s, e]) => strip
    ? `<rect class="work strip" x="${X(s)}" y="${H - B - 4}" width="${X(e) - X(s)}" height="4"/>`
    : `<rect class="work" x="${X(s)}" y="${TOP}" width="${X(e) - X(s)}" height="${H - TOP - B}"/>`).join("");
  g += gaps.map(([a, b]) => `<rect class="gap" fill="url(#${hatch})" x="${X(Math.max(a, x0))}" y="${TOP}" width="${Math.max(0, X(Math.min(b, x1)) - X(Math.max(a, x0)))}" height="${H - TOP - B}"/>`).join("");
  const gridV = yfmt ? [0, 1, 2, 3, 4].map(i => i * step) : [0, 25, 50, 75];
  g += gridV.map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${yfmt ? yfmt(v) : v + "%"}</text>`).join("");
  if (unit) g += `<text class="unit" x="${L + 4}" y="${TOP + 11}">${unit}</text>`; // dentro l'area, sotto la riga più alta: non tocca le etichette dell'asse
  if (!yfmt) g += `<line class="lim" x1="${L}" x2="${W - R}" y1="${Y(100)}" y2="${Y(100)}"/><text x="${L - 8}" y="${Y(100) + 4}" text-anchor="end">100%</text>`;
  if (ref) {
    // etichetta del budget sul lato dove la curva è più lontana dalla linea, così non la copre
    const near = (a, b) => Math.max(0, ...series.flatMap(s => s.pts.filter(p => p[0] >= a && p[0] <= b).map(p => p[1])));
    const q = (x1 - x0) / 4, leftFree = Math.abs(near(x0, x0 + q) - ref.v) > Math.abs(near(x1 - q, x1) - ref.v);
    g += `<line class="ref" x1="${L}" x2="${W - R}" y1="${Y(ref.v)}" y2="${Y(ref.v)}"/><text class="ref-lab" x="${leftFree ? L + 4 : W - R}" y="${Y(ref.v) - 5}" text-anchor="${leftFree ? "start" : "end"}">${ref.label}</text>`;
  }
  g += days.map(t => `<line class="day" x1="${X(t)}" x2="${X(t)}" y1="${TOP}" y2="${H - B}"/>`).join("");
  // etichette dell'asse diradate: almeno 52px tra una e l'altra, così non si sovrappongono sugli schermi stretti
  let lastX = -1e9;
  g += ticks.filter(([t]) => { const x = X(t); if (x < L - 1 || x > W - R + 1 || x - lastX < 52) return false; lastX = x; return true; })
    .map(([t, lab]) => `<text x="${X(t)}" y="${H - 7}" text-anchor="middle">${lab}</text>`).join("");
  if (now > x0 && now < x1) g += `<line class="now" x1="${X(now)}" x2="${X(now)}" y1="${TOP - 6}" y2="${H - B}"/><text x="${X(now)}" y="${TOP - 4}" text-anchor="middle" class="vlab">adesso</text>`;
  for (const s of series) {
    for (const seg of s.gappy ? segments(s.pts, gaps) : [s.pts]) {
      if (seg.length > 1) g += s.smooth
        ? (() => {
            const d = smoothPath(seg.map(([t, v]) => [X(t), Y(v)]));
            // con un riferimento (budget) linea e area sfumano in verticale: petrolio al budget, verde sotto, rosso sopra
            const grad = ref && s.overRef ? ` style="%P:url(#gr-${el.id})"` : "";
            const area = s.area ? `<path class="${s.cls} area"${grad.replace("%P", "fill")} d="${d}L${X(seg.at(-1)[0])},${Y(0)}L${X(seg[0][0])},${Y(0)}Z"/>` : "";
            return `${area}<path class="${s.cls}"${grad.replace("%P", "stroke")} d="${d}"/>`;
          })()
        : `<polyline class="${s.cls}" points="${seg.map(([t, v]) => `${X(t)},${Y(v)}`).join(" ")}"/>`;
    }
    // pallini diradati: almeno 6px tra uno e l'altro, così le misure fitte non diventano una macchia
    let lastDot = -1e9;
    if (s.dots) g += (Array.isArray(s.dots) ? s.dots : s.pts).filter(([t]) => { const x = X(t); if (x - lastDot < 6) return false; lastDot = x; return true; })
      .map(([t, v]) => `<circle class="${s.cls}" cx="${X(t)}" cy="${Y(v)}" r="3"/>`).join("");
  }
  if (ref && series.some(s => s.overRef)) {
    // scala fissa sul budget: 0 = verde, budget = petrolio, doppio del budget = rosso (oltre resta rosso, spread "pad")
    g += `<linearGradient id="gr-${el.id}" gradientUnits="userSpaceOnUse" x1="0" y1="${Y(2 * ref.v)}" x2="0" y2="${Y(0)}"><stop offset="0" style="stop-color:var(--bad)"/><stop offset=".5" style="stop-color:var(--pen)"/><stop offset="1" style="stop-color:var(--ok)"/></linearGradient>`;
  }
  g += marks.filter(m => m.t > x0 && m.t < x1).map(m => {
    const x = X(m.t), left = x > (L + W - R) / 2, c = m.cls || "bad";
    return `<line class="mark-stem ${c}" x1="${x}" x2="${x}" y1="${TOP + 2}" y2="${Y(m.v)}"/><circle class="mark ${c}" cx="${x}" cy="${Y(m.v)}" r="4.5"/>`
      + `<text class="mark-lab ${c}" x="${x + (left ? -6 : 6)}" y="${TOP + 12}" text-anchor="${left ? "end" : "start"}">${m.label}</text>`;
  }).join("");
  g += `<g class="hov" visibility="hidden"><line y1="${TOP}" y2="${H - B}"/>${series.map(s => `<circle class="${s.cls}" r="5"/>`).join("")}</g>`;
  g += `<rect class="hit" tabindex="0" data-k="${el.id}:hit" role="img" aria-label="Valori del grafico: usa le frecce sinistra e destra" x="${L}" y="${TOP}" width="${W - L - R}" height="${H - TOP - B}"/>`;
  const legend = [
    ...series.map(s => `<button type="button" class="lg" data-cls="${s.cls}" data-k="${el.id}:${s.cls}" aria-pressed="${!el.classList.contains("off-" + s.cls)}"><i class="sw ${s.cls}"></i>${s.name}</button>`),
    ref ? `<span><i class="sw budget"></i>${ref.label}</span>` : "",
    series.some(s => s.overRef) ? `<span><i class="sw over"></i>sopra il budget</span>` : "",
    gaps.some(([a, b]) => b > x0 && a < x1) ? `<span><i class="sw gap"></i>nessun dato</span>` : "",
    bands.length ? `<span><i class="sw work"></i>ore di lavoro</span>` : "",
  ].join("");
  el.innerHTML = `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${g}</svg><div class="leg">${legend}</div>`;
  el.querySelectorAll(".lg").forEach(b => b.onclick = () => b.setAttribute("aria-pressed", !el.classList.toggle("off-" + b.dataset.cls)));

  const svg = el.querySelector("svg"), hov = svg.querySelector(".hov"), cross = hov.querySelector("line"), dots = hov.querySelectorAll("circle");
  const snap = (x1 - x0) * 14 / (W - L - R);
  const hit = svg.querySelector(".hit");
  hit.onmousemove = e => {
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W;
    showAt(x0 + (px - L) / (W - L - R) * (x1 - x0), e);
  };
  // tastiera: istanti di tutte le serie visibili, in ordine; ←/→ passano al precedente/successivo
  const times = [...new Set(series.flatMap(s => s.pts.map(p => p[0])))].filter(t => t >= x0 && t <= x1).sort((a, b) => a - b);
  hit.onkeydown = e => {
    if (!times.length || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const i = el._ki ?? times.findIndex(t => t > Date.now()); // si parte da adesso, non dalla fine della proiezione
    el._ki = e.key === "Home" ? 0 : e.key === "End" ? times.length - 1 : Math.max(0, Math.min(times.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)));
    const r = svg.getBoundingClientRect(), t = times[el._ki];
    $("sr").textContent = plain(showAt(t, { clientX: r.left + X(t) / W * r.width, clientY: r.top + TOP + 8 }));
  };
  hit.onblur = () => { hov.setAttribute("visibility", "hidden"); tip.hidden = true; };
  function showAt(t, e) {
    const px = X(t);
    const inWork = bands.some(([s, e2]) => t >= s && t < e2), gap = inGap(gaps, t);
    const rows = [`<b>${fmt(t)}</b> <span class="q">${inWork ? "· in orario di lavoro" : ""}</span>`];
    series.forEach((s, i) => {
      // i dati reali esistono solo nel passato e fuori dai buchi
      const p = el.classList.contains("off-" + s.cls) || (s.gappy && (t > now || gap)) ? null : at(s.pts, t, snap);
      dots[i].setAttribute("visibility", p ? "visible" : "hidden");
      if (s.gappy && gap) rows.push(`<i class="sw gap"></i>${s.name}: <b>nessun dato</b>`);
      if (!p) return;
      dots[i].setAttribute("cx", X(p[0])); dots[i].setAttribute("cy", Y(p[1]));
      rows.push(`<i class="sw ${s.cls}"></i>${s.name}: <b>${(s.fmt || pc)(p[1])}</b>`);
    });
    cross.setAttribute("x1", px); cross.setAttribute("x2", px);
    hov.setAttribute("visibility", "visible");
    showTip(e, rows.join("<br>"));
    return rows.join("<br>");
  }
  hit.onmouseleave = () => { hov.setAttribute("visibility", "hidden"); tip.hidden = true; };
}

// Barre per giorno: rows = [{data, v, tip}], fmt formatta il valore.
const bars = (el, ...a) => fitted(el, () => drawBars(el, ...a));
function drawBars(el, rows, fmt, unit, label) {
  const H = el._h;
  el._rows = rows; // per il popup dettaglio
  const L = 64; // etichette come "400 Mln" più larghe delle percentuali
  const W = width(el), n = rows.length, bw = (W - L - R) / n;
  const step = nice(Math.max(...rows.map(r => r.v), 1e-9) / 4), ymax = step * 4;
  const Y = v => TOP + (1 - v / ymax) * (H - TOP - B);
  const avg = rows.reduce((a, r) => a + r.v, 0) / n;
  const every = Math.ceil(n / Math.floor((W - L - R) / 56)); // un'etichetta ogni N barre se sono tante
  let g = [0, 1, 2, 3, 4].map(i => i * step)
    .map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join("");
  g += rows.map((r, i) => {
    const w = Math.min(36, bw * .62), x = L + i * bw + (bw - w) / 2;
    const d = r.v - avg, cmp = n > 1 ? `<br><span class='q'>${d >= 0 ? "+" : "−"}${fmt(Math.abs(d))} rispetto alla media (${fmt(avg)})</span>` : "";
    const lab = (n - 1 - i) % every === 0;
    const tipHtml = `<b>${new Date(T(r.data)).toLocaleDateString("it", { weekday: "long", day: "numeric", month: "long" })}</b><br>${fmt(r.v)} ${unit}${r.tip || ""}${cmp}`;
    // barra impilata se ci sono le parti (dal basso verso l'alto), altrimenti un solo blocco
    let acc = 0;
    const segs = (r.parts || [{ c: "", v: r.v }]).map(p => {
      const y = Y(acc + p.v), h = Y(acc) - y; acc += p.v;
      return h < .5 ? "" : `<rect class="${p.c}" x="${x}" y="${y}" width="${w}" height="${h}"${r.parts ? "" : ' rx="2"'}/>`;
    }).join("");
    return `<g class="b" tabindex="0" role="img" aria-label="${plain(tipHtml)}" data-k="${el.id}:${r.data}" data-tip="${tipHtml}">${segs || `<rect x="${x}" y="${Y(0) - 1}" width="${w}" height="1"/>`}</g>
      ${lab ? `<text x="${x + w / 2}" y="${H - 7}" text-anchor="middle">${day(T(r.data))}</text>` : ""}`;
  }).join("");
  const summary = `${label}: ${n} ${n === 1 ? "giorno" : "giorni"}, ultimo ${fmt(rows.at(-1).v)} ${unit}, media ${fmt(avg)}`;
  const legend = rows[0].parts ? `<div class="leg">${TOK_PARTS.map(([c, name]) => `<span><i class="sw sq ${c}"></i>${name}</span>`).join("")}</div>` : "";
  el.innerHTML = `<svg class="ch" viewBox="0 0 ${W} ${H}" role="group" aria-label="${summary}">${g}</svg>${legend}`;
}
// Popup dettaglio di una barra: clic o Invio/Spazio sulla barra, Esc o "Chiudi" per uscire.
const nf = n => (+n).toLocaleString("it");
function tokDetail(r, punti) {
  const pct = n => r.totale ? `${(n / r.totale * 100).toLocaleString("it", { maximumFractionDigits: n / r.totale < .01 ? 2 : 1 })}%` : "–";
  const body = TOK_PARTS.slice().reverse().map(([c, name, k]) => `<tr><th scope="row"><i class="sw sq ${c}"></i>${name}</th><td>${nf(r[k] || 0)}</td><td>${pct(r[k] || 0)}</td></tr>`).join("");
  const extra = punti > 0 ? `<p class="q">${f1(punti)} punti del limite settimanale, circa ${tk(r.totale / punti)} token per punto.</p>` : "";
  return `<table><thead><tr><th>Tipo</th><th>Token</th><th>Quota</th></tr></thead><tbody>${body}</tbody><tfoot><tr><th scope="row">Totale</th><td>${nf(r.totale)}</td><td></td></tr></tfoot></table>${extra}`
    + `<p class="q">La cache letta pesa poco sul limite: il totale sopravvaluta il consumo reale.</p>`;
}
function openDetail(g) {
  const el = g.closest(".chart"), r = el?._rows?.find(x => g.dataset.k === `${el.id}:${x.data}`);
  if (!r) return;
  $("dlg-title").textContent = new Date(T(r.data)).toLocaleDateString("it", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  $("dlg-body").innerHTML = r.detail || `<p>${plain(r.tip || "")}</p>`;
  document.getElementById("tip").hidden = true;
  $("dlg").showModal();
}
document.addEventListener("click", e => { const g = e.target.closest?.("g.b"); if (g) openDetail(g); else if (e.target === $("dlg")) $("dlg").close(); });
document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("g.b")) { e.preventDefault(); openDetail(e.target); } });
// Tipi di token, dal basso verso l'alto della barra: la cache letta è quasi tutto, l'output è la cima.
const TOK_PARTS = [["p-letta", "cache letta", "cache_letta"], ["p-scritta", "cache scritta", "cache_scritta"], ["p-input", "input", "input"], ["p-output", "output", "output"]];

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
  lines(el, { x0, x1, ticks, days, fmt, yfmt: f1, unit: "punti/h", bands: workBands(cfg, x0, x1), strip: burnMode === "oggi", gaps,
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

// Token per punto del limite settimanale: media pesata sui giorni con entrambe le misure;
// senza giorni misurati, ripiego sulla settimana in corso. Un solo numero per KPI e nota.
function tokPerPoint(d) {
  const tok = Object.fromEntries((d.token?.giornaliero || []).map(r => [r.data, r.totale]));
  const days = (d.giornaliero || []).filter(r => r.punti > 0 && tok[r.data]);
  const rows = days.map(r => ({ data: r.data, v: tok[r.data] / r.punti, tip: `<br><span class='q'>${tk(tok[r.data])} token su ${f1(r.punti)} punti</span>` }));
  const sumP = days.reduce((a, r) => a + r.punti, 0), sumT = days.reduce((a, r) => a + tok[r.data], 0);
  const w = d.settimana, ts = d.token?.settimana;
  const avg = sumP ? sumT / sumP : w?.pct && ts ? ts.totale / w.pct : null;
  return { avg, rows, basis: sumP ? `${rows.length} ${rows.length === 1 ? "giorno misurato" : "giorni misurati"}` : "stima sulla settimana in corso" };
}

function history(d) {
  const el = $("ch-days"), tpp = tokPerPoint(d), nPunti = (d.giornaliero || []).length;
  const few = { punti: nPunti, ratio: tpp.rows.length };
  document.querySelectorAll("[data-mode]").forEach(b => {
    const n = few[b.dataset.mode], off = n != null && n < 3;
    b.disabled = off;
    b.title = off ? `Servono almeno 3 giorni di misure: per ora ${n === 1 ? "ce n'è 1" : `ce ne sono ${n}`}` : "";
    if (off && histMode === b.dataset.mode) histMode = "token";
  });
  document.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === histMode));
  $("tips").hidden = tpp.avg == null;
  // stima su pochi giorni: nessun grassetto, e lo dice
  const basis = tpp.rows.length === 1 ? "stima su 1 giorno" : tpp.basis;
  if (tpp.avg != null) $("tips-txt").innerHTML = `1 punto del limite settimanale vale circa ${tpp.rows.length >= 3 ? `<b>${tk(tpp.avg)} token</b>` : `${tk(tpp.avg)} token`} (${basis}). Quasi tutto è cache letta, che pesa poco sul limite: il rapporto cambia molto con il tipo di lavoro.`;
  if (histMode === "ratio") {
    const n = tpp.rows.length;
    $("hist-msg").textContent = "Token usati per ogni punto del limite settimanale, giorno per giorno.";
    return n >= 3 ? bars(el, tpp.rows, tk, "token per punto", "Token per punto del limite settimanale")
      : el.textContent = `Servono almeno 3 giorni con token e punti misurati per un confronto: per ora ${n === 1 ? "ce n'è 1" : `ce ne sono ${n}`}.`;
  }
  if (histMode === "token") {
    const pts = Object.fromEntries((d.giornaliero || []).map(r => [r.data, r.punti]));
    const rows = (d.token?.giornaliero || []).map(r => ({ data: r.data, v: r.totale,
      parts: TOK_PARTS.map(([c, , k]) => ({ c, v: r[k] || 0 })),
      tip: TOK_PARTS.slice().reverse().map(([c, name, k]) => `<br><i class='sw sq ${c}'></i>${name} <b>${tk(r[k] || 0)}</b>`).join("") + `<br><span class='q'>Clic per il dettaglio</span>`,
      detail: tokDetail(r, pts[r.data]) }));
    $("hist-msg").textContent = rows.length ? `Token per giorno, ultimi ${rows.length} giorni.` : "";
    return rows.length ? bars(el, rows, tk, "token", "Token per giorno") : el.textContent = "Nessuna trascrizione trovata.";
  }
  const rows = (d.giornaliero || []).map(r => ({ data: r.data, v: r.punti }));
  $("hist-msg").textContent = "Punti del limite settimanale consumati ogni giorno.";
  rows.length >= 3 ? bars(el, rows, f1, "punti", "Punti settimanali per giorno")
    : el.textContent = `Servono almeno 3 giorni con misure per un confronto: per ora ${rows.length === 1 ? "ce n'è 1" : `ce ne sono ${rows.length}`}.`;
}
document.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => {
  histMode = b.dataset.mode;
  document.querySelectorAll("[data-mode]").forEach(x => x.setAttribute("aria-pressed", x === b));
  if (last) charts(last);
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
      days: mids.filter(t => t > x0 && t < x1), bands: workBands(cfg, x0, x1), strip: true, gaps: dataGaps(st, w.reset),
      marks: w.esaurito_il ? [{ t: T(w.esaurito_il), v: 100, cls: weekView(w).cls, label: `${weekView(w).recover ? "con la media della settimana: " : ""}finisce verso ${versoGiorno(w.esaurito_il)}` }] : [],
      label: `Settimana: usato ${pc(w.pct)}, ${w.esaurito_il ? `a questo ritmo finisce verso ${versoGiorno(w.esaurito_il)}` : `al reset circa ${Math.round(w.previsto_al_reset)}%`}`,
      series: [
        { cls: "budget", name: "budget fino al reset", pts: w.curva.map(c => [T(c[0]), c[2]]), fmt: v => `circa ${Math.round(v)}%` },
        { cls: "proiez", name: "proiezione", pts: w.curva.map(c => [T(c[0]), c[1]]), fmt: v => `circa ${Math.round(v)}%` },
        { cls: "reale", name: "reale", pts: wLine, dots: reale, gappy: true },
      ],
    });
  }
  if (s) {
    const x1 = T(s.reset), x0 = x1 - 5 * 36e5;
    const reale = st.filter(r => r.kind === "five_hour" && same(r, s.reset)).map(r => [T(r.t), r.pct]);
    const now = Date.now(), lastPt = [now, reale.at(-1)?.[1] ?? s.pct]; // la proiezione parte da adesso, non dall'ultimo dato
    lines($("ch-sess"), {
      x0, x1, fmt: hhmm, bands: workBands(cfg, x0, x1), strip: true,
      ticks: Array.from({ length: 6 }, (_, i) => x0 + i * 36e5).map(t => [t, hhmm(t)]),
      marks: s.esaurito_il ? [{ t: T(s.esaurito_il), v: 100, cls: "bad", label: `finisce verso le ${verso(s.esaurito_il)}` }] : [],
      label: `Sessione 5h: usato ${pc(s.pct)}, ${s.esaurito_il ? `a questo ritmo finisce verso le ${verso(s.esaurito_il)}` : `al reset circa ${Math.round(s.al_reset)}%`}`,
      series: [
        { cls: "proiez", name: "proiezione", pts: [lastPt, [x1, s.al_reset]], fmt: v => `circa ${Math.round(v)}%` },
        { cls: "reale", name: "reale", pts: reale.length ? [...reale, lastPt] : reale, dots: reale, gappy: true },
      ],
    });
  }
  history(d);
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

const tokTip = (title, t) => `<b>${title}</b><br>input ${tk(t.input)}<br>output ${tk(t.output)}<br>cache scritta ${tk(t.cache_scritta)}<br>cache letta ${tk(t.cache_letta)}<br><span class='q'>La cache letta è quasi tutto il totale e pesa poco sul limite.</span>`;
const kpi = (key, lab, v, unit, sub, extra = "", cls = "", tipHtml = "") =>
  `<div class="kpi"${tipHtml ? ` tabindex="0" data-k="kpi:${key}" data-tip="${tipHtml}"` : ""}><dt>${lab}</dt><dd><div class="v ${cls}">${v}${unit ? `<small>${unit}</small>` : ""}</div>${extra}<div class="s">${sub}</div></dd></div>`;

// Verdetto in due righe: la prima risponde a "ci sto dentro?", la seconda dice cosa fare.
const verdict = (cls, head, rest) => `<b class="${cls}">${head}</b>${rest}`;

function week(d) {
  const w = d.settimana, tok = d.token || {};
  if (!w) return;
  const oggi = w.ritmo_oggi, v = weekView(w), st = v.cls;
  const avg = `media della settimana ${f1(w.ritmo_ora)} punti/h, budget ${f1(w.budget_ora)}`;
  const cap = ` Per arrivare al reset resta sotto il ${Math.floor(w.a_fine_oggi_max)}% a fine giornata.`;
  $("week-meta").textContent = `reset ${when(w.reset)}`;
  setLive("week-msg", !w.esaurito_il
    ? verdict("ok", `A questo ritmo arrivi al reset con circa ${ilPc(Math.round(w.previsto_al_reset))}.`, ` Ore di lavoro: ${w.ore_lavoro_fatte} fatte, ${w.ore_lavoro_rimaste} rimaste.`)
    : v.recover
    ? verdict("warn", `In recupero: al ritmo di oggi arrivi al reset con circa ${ilPc(v.today)}.`, ` Con la ${avg}, il limite finirebbe verso ${versoGiorno(w.esaurito_il)}.${cap}`)
    : verdict(st, `A questo ritmo il limite finisce verso ${versoGiorno(w.esaurito_il)}.`, ` In base alla ${avg}.${cap}`));
  $("week-kpi").innerHTML = [
    kpi("w-usato", "Usato", pc(w.pct), "", `massimo stasera ${Math.floor(w.a_fine_oggi_max)}%`, meter(w.pct, v.recover ? "" : st)),
    kpi("w-budget", "Budget", f1(w.budget_ora), "punti/h", "per ora di lavoro"),
    kpi("w-ritmo", "Media oggi", oggi == null ? "–" : f1(oggi), oggi == null ? "" : "punti/h", "in orario, da stamattina", "", oggi == null ? "" : weekState(w, oggi)),
    tok.settimana ? kpi("w-token", "Token", tk(tok.settimana.totale), "", "dal reset settimanale", "", "", tokTip("Token dal reset settimanale", tok.settimana)) : "",
  ].join("");
}

function session(d) {
  const s = d.sessione, tok = d.token || {}, reali = d.finestre_oggi || [];
  if (!s) return;
  const left = Math.max(0, Math.round((T(s.reset) - Date.now()) / 6e4));
  $("sess-meta").textContent = `reset ${hhmm(s.reset)} · tra ${left >= 60 ? `${Math.floor(left / 60)} h ${left % 60} min` : `${left} min`}`;
  // ritmo massimo per arrivare al reset senza finire: punti rimasti diviso ore rimaste
  const maxRate = left > 0 ? Math.max(0, 100 - s.pct) / (left / 60) : 0;
  setLive("sess-msg", s.esaurito_il
    ? verdict("bad", `A questo ritmo finisce verso le ${verso(s.esaurito_il)}, prima del reset.`, ` Per arrivare alle ${hhmm(s.reset)} resta sotto ${f1(maxRate)} punti/h, oppure fermati: alle ${hhmm(s.reset)} riparte da zero.`)
    : verdict("ok", `A questo ritmo arrivi al reset con circa ${ilPc(Math.round(s.al_reset))}.`, ` Alle ${hhmm(s.reset)} riparte da zero.`));
  const start = reali.length ? T(reali.at(-1)) : T(s.reset) - 5 * 36e5;
  $("sess-kpi").innerHTML = [
    kpi("s-usato", "Usato", pc(s.pct), "", `reset ${hhmm(s.reset)}`, meter(s.pct, s.esaurito_il && "bad")),
    kpi("s-reset", "Al reset", `${Math.round(s.al_reset)}%`, "", "stima, a questo ritmo", "", s.al_reset >= 100 ? "bad" : s.al_reset >= 80 ? "warn" : ""),
    kpi("s-inizio", "Iniziata", hhmm(start), "", (() => {
      const m = minToday(new Date(start).toISOString()), f = d.piano.finestre.reduce((b, x) => Math.abs(min(x.inizio) - m) < Math.abs(min(b.inizio) - m) ? x : b);
      return `consigliata ${f.inizio}`;
    })()),
    tok.sessione ? kpi("s-token", "Token", tk(tok.sessione.totale), "", tok.oggi ? `oggi ${tk(tok.oggi.totale)}` : "", "", "", tokTip("Token in questa finestra", tok.sessione)) : "",
  ].join("");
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

// Verdetto della pagina nell'intestazione: le due risposte e la prossima finestra consigliata, leggibili in due secondi.
function headline(d) {
  const w = d.settimana, s = d.sessione, next = nextStep(d).short, wv = w && weekView(w);
  const parts = [
    w && `<b class="pill ${wv.cls}">${wv.short}</b>`,
    s && (s.esaurito_il ? `<b class="pill bad">Sessione: finisce verso le ${verso(s.esaurito_il)}</b>` : `<b class="pill ok">Sessione in linea</b>`),
    next && `<span>${next}</span>`,
  ].filter(Boolean);
  setLive("verdict", parts.join(""));
}

function render(d) {
  const { config: cfg, piano } = d, reali = d.finestre_oggi || [];
  keepFocus(() => {
    // valore principale = la prossima cosa da fare: il ping se la giornata non è iniziata, poi la prossima finestra
    const ns = nextStep(d);
    $("next").textContent = ns.at; $("next-txt").textContent = ns.txt;
    $("ping-txt").innerHTML = `ping consigliato <b>${piano.ping}</b>`;
    $("plan-meta").textContent = `Con il ping ${piano.finestre.length} finestre da 5h cadono in orario di lavoro, senza solo ${piano.finestre_senza_ping}`;
    const diff = reali.length ? Math.round(minToday(reali[0]) - min(piano.ping)) : 0;
    $("real-txt").innerHTML = reali.length
      ? `prima sessione oggi <b>${hhmm(reali[0])}</b> (circa), ${diff === 0 ? "in linea col ping" : `${Math.abs(diff)} min ${diff > 0 ? "dopo" : "prima"} del ping`}`
        + (reali.length > 1 ? ` · poi ${reali.slice(1).map(hhmm).join(", ")}` : "")
      : "nessuna sessione oggi";
    timeline(cfg, piano, reali);
    freshness(d.ricevuto);
    headline(d);
    week(d);
    session(d);
  });
  charts(d);
}

async function load() {
  try {
    const d = await (await fetch("/api")).json();
    // nessun dato nuovo e tooltip aperto: aggiorna solo i testi, il grafico che stai leggendo resta fermo
    if (last && d.ricevuto === last.ricevuto && !tip.hidden) { freshness(d.ricevuto); headline(d); return; }
    render(last = d);
  } catch { $("fresh").innerHTML = `<span class="bad">Server non raggiungibile: avvia avvia.bat.</span>`; }
}
addEventListener("resize", () => { if (last) { timeline(last.config, last.piano, last.finestre_oggi || []); charts(last); } });
load();
setInterval(load, 60000);
