// Parti condivise tra Dashboard e Analisi: formattatori, tooltip, grafici a linee e a barre, popup dettaglio.
const $ = id => document.getElementById(id);
const min = s => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const hhmm = iso => new Date(iso).toLocaleTimeString(LANG, { hour: "2-digit", minute: "2-digit" });
const when = iso => new Date(iso).toLocaleString(LANG, { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const T = iso => new Date(iso).getTime();
const day = t => new Date(t).toLocaleDateString(LANG, { weekday: "short", day: "numeric" });
const tk = n => new Intl.NumberFormat(LANG, { notation: "compact", maximumFractionDigits: 1 }).format(n);
const pc = v => `${(+v).toLocaleString(LANG, { maximumFractionDigits: 1 })}%`;
const f1 = v => (+v).toLocaleString(LANG, { maximumFractionDigits: 1 });
// Testo semplice dal tooltip HTML, per aria-label e per la zona letta dallo screen reader.
const plain = html => html.replace(/<br>/g, ". ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").replace(/\s+\./g, ".").trim();
const nice = x => { const p = 10 ** Math.floor(Math.log10(x)); return [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= x); };
const L = 44, R = 12, TOP = 14, B = 24, MINH = 230;
// Disegna il grafico alto quanto lo spazio libero nel contenitore (el._avail, misurato in charts()):
// primo disegno, misura quanto occupano legenda e margini, poi ridisegna correggendo l'altezza.
function fitted(el, draw) {
  const avail = el._avail || 0;
  const mh = +el.dataset.minh || MINH;
  el._h = Math.max(mh, avail - 34); draw();
  const top = el.getBoundingClientRect().top;
  const used = Math.max(...[...el.children].map(c => c.getBoundingClientRect().bottom)) - top;
  const h = el._h - (used - avail);
  if (avail && Math.abs(used - avail) > 1 && h >= mh) { el._h = h; draw(); }
}
// Larghezza del viewBox = larghezza reale del contenitore: il testo resta a 11px a ogni dimensione.
const width = el => Math.max(320, el.clientWidth);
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
function drawLines(el, { x0, x1, series, ticks, days = [], bands = [], fmt, yfmt = null, ref = null, gaps = [], marks = [], strip = false, label = "", unit = "", compact = false, perDay = false }) {
  const H = el._h, S = { hit: t("chart.hit"), over: t("leg.over"), gap: t("leg.gap"), work: t("work.hours"), inw: t("work.in"), now: t("tl.now") };
  const W = width(el), vals = series.flatMap(s => s.pts.map(p => p[1]));
  const step = yfmt && nice(Math.max(...vals, ref?.v || 0, 1e-9) * 1.15 / 4); // 15% di margine sopra il picco
  const ymax = yfmt ? step * 4 : 105; // ponytail: oltre il 100% il limite è finito, basta vedere che lo supera
  // compact: l'asse conta solo le fasce di lavoro (warp = ms di lavoro da x0); fuori fascia i punti cadono sul bordo
  const wb = bands, tot = bands.reduce((a, [s, e]) => a + e - s, 0);
  compact = compact && tot > 0;
  const warp = t => { let a = 0; for (const [s, e] of wb) { if (t >= e) a += e - s; else { if (t > s) a += t - s; break; } } return a; };
  const unwarp = w => { for (const [s, e] of wb) { if (w <= e - s) return s + w; w -= e - s; } return x1; };
  const XW = w => L + w / tot * (W - L - R);
  const X = compact ? t => XW(warp(t)) : t => L + (t - x0) / (x1 - x0) * (W - L - R), Y = v => TOP + (1 - Math.min(v, ymax) / ymax) * (H - TOP - B);
  if (compact) { // etichette al centro delle fasce del giorno, solo giorni con lavoro; separatori ai confini tra giorni
    ticks = perDay
      ? ticks.flatMap(([t, lab]) => { const b = wb.filter(([s, e]) => e > t - 432e5 && s < t + 432e5); return b.length ? [[b, lab]] : []; })
          .map(([b, lab]) => [{ x: XW((warp(b[0][0]) + warp(b.at(-1)[1])) / 2) }, lab])
      : ticks.filter(([t]) => wb.some(([s, e]) => t >= s && t <= e)); // etichette orarie: solo quelle dentro le fasce
    days = days.filter(t => wb.some(([s]) => s >= t && s < t + 864e5));
    bands = []; // tutto è lavoro: niente campitura
  }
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
  const TX = t => t.x ?? X(t);
  g += ticks.filter(([t]) => { const x = TX(t); if (x < L - 1 || x > W - R + 1 || x - lastX < 52) return false; lastX = x; return true; })
    .map(([t, lab]) => `<text x="${TX(t)}" y="${H - 7}" text-anchor="middle">${lab}</text>`).join("");
  if (now > x0 && now < x1) g += `<line class="now" x1="${X(now)}" x2="${X(now)}" y1="${TOP - 6}" y2="${H - B}"/><text x="${X(now)}" y="${TOP - 4}" text-anchor="middle" class="vlab">${S.now}</text>`;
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
  g += `<rect class="hit" tabindex="0" data-k="${el.id}:hit" role="img" aria-label="${S.hit}" x="${L}" y="${TOP}" width="${W - L - R}" height="${H - TOP - B}"/>`;
  const legend = [
    ...series.map(s => `<button type="button" class="lg" data-cls="${s.cls}" data-k="${el.id}:${s.cls}" aria-pressed="${!el.classList.contains("off-" + s.cls)}"><i class="sw ${s.cls}"></i>${s.name}</button>`),
    ref ? `<span><i class="sw budget"></i>${ref.label}</span>` : "",
    series.some(s => s.overRef) ? `<span><i class="sw over"></i>${S.over}</span>` : "",
    gaps.some(([a, b]) => b > x0 && a < x1) ? `<span><i class="sw gap"></i>${S.gap}</span>` : "",
    bands.length ? `<span><i class="sw work"></i>${S.work}</span>` : "",
  ].join("");
  el.innerHTML = `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${g}</svg><div class="leg">${legend}</div>`;
  el.querySelectorAll(".lg").forEach(b => b.onclick = () => b.setAttribute("aria-pressed", !el.classList.toggle("off-" + b.dataset.cls)));

  const svg = el.querySelector("svg"), hov = svg.querySelector(".hov"), cross = hov.querySelector("line"), dots = hov.querySelectorAll("circle");
  const snap = (compact ? tot : x1 - x0) * 14 / (W - L - R);
  const hit = svg.querySelector(".hit");
  hit.onmousemove = e => {
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W, f = (px - L) / (W - L - R);
    showAt(compact ? unwarp(f * tot) : x0 + f * (x1 - x0), e);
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
    const rows = [`<b>${fmt(t)}</b> <span class="q">${inWork ? "· " + S.inw : ""}</span>`];
    series.forEach((s, i) => {
      // i dati reali esistono solo nel passato e fuori dai buchi
      const p = el.classList.contains("off-" + s.cls) || (s.gappy && (t > now || gap)) ? null : at(s.pts, t, snap);
      dots[i].setAttribute("visibility", p ? "visible" : "hidden");
      if (s.gappy && gap) rows.push(`<i class="sw gap"></i>${s.name}: <b>${S.gap}</b>`);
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
    const d = r.v - avg, cmp = n > 1 ? `<br><span class='q'>${t("bars.vsavg", { d: (d >= 0 ? "+" : "−") + fmt(Math.abs(d)), avg: fmt(avg) })}</span>` : "";
    const lab = (n - 1 - i) % every === 0;
    const tipHtml = `<b>${new Date(T(r.data)).toLocaleDateString(LANG, { weekday: "long", day: "numeric", month: "long" })}</b><br>${fmt(r.v)} ${unit}${r.tip || ""}${cmp}`;
    // barra impilata se ci sono le parti (dal basso verso l'alto), altrimenti un solo blocco
    let acc = 0;
    const segs = (r.parts || [{ c: "", v: r.v }]).map(p => {
      const y = Y(acc + p.v), h = Y(acc) - y; acc += p.v;
      return h < .5 ? "" : `<rect class="${p.c}" x="${x}" y="${y}" width="${w}" height="${h}"${r.parts ? "" : ' rx="2"'}/>`;
    }).join("");
    return `<g class="b" tabindex="0" role="img" aria-label="${plain(tipHtml)}" data-k="${el.id}:${r.data}" data-tip="${tipHtml}">${segs || `<rect x="${x}" y="${Y(0) - 1}" width="${w}" height="1"/>`}</g>
      ${lab ? `<text x="${x + w / 2}" y="${H - 7}" text-anchor="middle">${day(T(r.data))}</text>` : ""}`;
  }).join("");
  const summary = t("bars.summary", { label, n, last: `${fmt(rows.at(-1).v)} ${unit}`, avg: fmt(avg) });
  const legend = rows[0].parts ? `<div class="leg">${TOK_PARTS.map(([c, name]) => `<span><i class="sw sq ${c}"></i>${name}</span>`).join("")}</div>` : "";
  el.innerHTML = `<svg class="ch" viewBox="0 0 ${W} ${H}" role="group" aria-label="${summary}">${g}</svg>${legend}`;
}
// Popup dettaglio di una barra: clic o Invio/Spazio sulla barra, Esc o "Chiudi" per uscire.
const nf = n => (+n).toLocaleString(LANG);
function tokDetail(r, punti) {
  const pct = n => r.totale ? `${(n / r.totale * 100).toLocaleString(LANG, { maximumFractionDigits: n / r.totale < .01 ? 2 : 1 })}%` : "–";
  const body = TOK_PARTS.slice().reverse().map(([c, name, k]) => `<tr><th scope="row"><i class="sw sq ${c}"></i>${name}</th><td>${nf(r[k] || 0)}</td><td>${pct(r[k] || 0)}</td></tr>`).join("");
  const extra = punti > 0 ? `<p class="q">${t("det.pts", { p: f1(punti), v: tk(r.totale / punti) })}</p>` : "";
  return `<table><thead><tr><th>${t("det.type")}</th><th>Token</th><th>${t("det.share")}</th></tr></thead><tbody>${body}</tbody><tfoot><tr><th scope="row">${t("det.total")}</th><td>${nf(r.totale)}</td><td></td></tr></tfoot></table>${extra}`
    + `<p class="q">${t("det.cache")}</p>`;
}
function openDetail(g) {
  const el = g.closest(".chart"), r = el?._rows?.find(x => g.dataset.k === `${el.id}:${x.data}`);
  if (!r) return;
  $("dlg-title").textContent = new Date(T(r.data)).toLocaleDateString(LANG, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  $("dlg-body").innerHTML = r.detail || `<p>${plain(r.tip || "")}</p>`;
  document.getElementById("tip").hidden = true;
  $("dlg").showModal();
}
document.addEventListener("click", e => { const g = e.target.closest?.("g.b"); if (g) openDetail(g); else if (e.target === $("dlg")) $("dlg").close(); });
document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("g.b")) { e.preventDefault(); openDetail(e.target); } });
// Tipi di token, dal basso verso l'alto della barra: la cache letta è quasi tutto, l'output è la cima.
const TOK_PARTS = [["p-letta", t("tok.read"), "cache_letta"], ["p-scritta", t("tok.written"), "cache_scritta"], ["p-input", "input", "input"], ["p-output", "output", "output"]];
// Testo dei dati (progetti, rami, file) dentro innerHTML: va sempre passato di qui.
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// KPI a colonna: etichetta, valore grande, riga sotto.
const kpi = (key, lab, v, unit, sub, extra = "", cls = "", tipHtml = "") =>
  `<div class="kpi"${tipHtml ? ` tabindex="0" data-k="kpi:${key}" data-tip="${tipHtml}"` : ""}><dt>${lab}</dt><dd><div class="v ${cls}">${v}${unit ? `<small>${unit}</small>` : ""}</div>${extra}<div class="s">${sub}</div></dd></div>`;

// Filtro date globale, uguale su Dashboard e Analisi: la scelta sta in localStorage, quindi vale in entrambe le pagine.
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const CAL = '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:15px;height:15px;display:block;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
const PRESET = [["oggi", t("per.today.b")], ["7", "7D"], ["30", "1M"], ["90", "3M"], ["tutto", "ALL"], ["custom", CAL]];
const DATA_OK = /^\d{4}-\d\d-\d\d$/;
// {tipo, da, a} con date YYYY-MM-DD in ora locale (null/null = tutto lo storico).
function filtro() {
  let f; try { f = JSON.parse(localStorage.filtroDate); } catch { /* scelta mai fatta o illeggibile */ }
  if (f?.tipo === "tutto") return { tipo: "tutto", da: null, a: null };
  if (f?.tipo === "custom" && DATA_OK.test(f.da) && DATA_OK.test(f.a)) return { tipo: "custom", da: f.da <= f.a ? f.da : f.a, a: f.da <= f.a ? f.a : f.da };
  const n = f?.tipo === "oggi" ? 1 : ["7", "30", "90"].includes(f?.tipo) ? +f.tipo : 30; // ponytail: default 30 giorni
  const d0 = new Date(); d0.setDate(d0.getDate() - (n - 1));
  return { tipo: n === 1 ? "oggi" : String(n), da: ymd(d0), a: ymd(new Date()) };
}
const giorniDi = f => f.da ? Math.round((new Date(f.a + "T12:00") - new Date(f.da + "T12:00")) / 864e5) + 1 : 0;
const dentro = (f, data) => (!f.da || data >= f.da) && (!f.a || data <= f.a);
function filtroLabel(f) {
  const d = s => new Date(s + "T12:00").toLocaleDateString(LANG, { day: "numeric", month: "short" });
  return f.tipo === "tutto" ? t("fl.all") : f.tipo === "oggi" ? t("per.today") : f.tipo === "custom" ? (f.da === f.a ? d(f.da) : t("fl.range", { a: d(f.da), b: d(f.a) })) : t("fl.last", { n: f.tipo });
}
// Disegna il filtro dentro #filtro; onChange parte a ogni scelta.
function montaFiltro(onChange) {
  const el = $("filtro"), f = filtro(), oggi = ymd(new Date());
  const salva = o => { localStorage.filtroDate = JSON.stringify(o); keepFocus(() => montaFiltro(onChange)); onChange(); };
  el.innerHTML = `<div class="seg" role="group" aria-label="${t("period.aria")}">${PRESET.map(([k, n]) => `<button type="button" data-f="${k}" data-k="f:${k}" aria-pressed="${k === f.tipo}"${k === "custom" ? ` aria-label="${t("pre.custom")}" data-tip="${t("pre.custom")}"` : ""}>${n}</button>`).join("")}</div>`
    + (f.tipo === "custom" ? `<label>${t("fl.from")} <input type="date" id="f-da" data-k="f:da" value="${f.da}" max="${oggi}"></label><label>${t("fl.to")} <input type="date" id="f-a" data-k="f:a" value="${f.a}" max="${oggi}"></label>` : "")
    + `<span class="meta">${filtroLabel(f)}</span>`;
  el.querySelectorAll("[data-f]").forEach(b => b.onclick = () => {
    if (b.dataset.f !== "custom") return salva({ tipo: b.dataset.f });
    const d0 = new Date(); d0.setDate(d0.getDate() - 6); // primo clic: ultima settimana, da aggiustare
    salva(f.tipo === "custom" ? f : { tipo: "custom", da: ymd(d0), a: oggi });
  });
  el.querySelectorAll("input").forEach(i => i.onchange = () => { const da = $("f-da").value, a = $("f-a").value; if (da && a) salva({ tipo: "custom", da, a }); });
}


// Token per punto del limite settimanale: media pesata sui giorni con entrambe le misure;
// senza giorni misurati, ripiego sulla settimana in corso. d = risposta di /api (già filtrata per periodo).
function tokPerPoint(d) {
  const tok = Object.fromEntries((d.token?.giornaliero || []).map(r => [r.data, r.totale]));
  const days = (d.giornaliero || []).filter(r => r.punti > 0 && tok[r.data]);
  const rows = days.map(r => ({ data: r.data, v: tok[r.data] / r.punti, tip: `<br><span class='q'>${t("tpp.tip", { v: tk(tok[r.data]), p: f1(r.punti) })}</span>` }));
  const sumP = days.reduce((a, r) => a + r.punti, 0), sumT = days.reduce((a, r) => a + tok[r.data], 0);
  const w = d.settimana, ts = d.token?.settimana;
  const avg = sumP ? sumT / sumP : w?.pct && ts ? ts.totale / w.pct : null;
  return { avg, rows, basis: sumP ? t("tpp.days", { n: rows.length }) : t("tpp.week") };
}
