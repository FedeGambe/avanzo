// Pagina Analisi: quattro viste (token, sessioni, tool e attività, ottimizza) su un periodo comune.
// La vista sta nell'indirizzo (#token); il periodo è il filtro date globale (grafici.js), uguale alla dashboard.
const VISTE = { token: t("vw.token"), sessioni: t("vw.sessioni"), tool: t("vw.tool"), ottimizza: t("vw.ottimizza") };
let vista = "token", dati = null, modo = "token", prog = localStorage.progetto || "", tempo = null;
// "Per giorno" ha quattro modi; punti e token per punto vengono da /api (limiti settimanali) e non esistono per singolo progetto.
const MODI = [["token", "Token"], ["costo", t("md.cost")], ["punti", t("md.points")], ["ratio", t("md.ratio")]];

const usd = v => v == null ? "–" : "$" + (+v).toLocaleString(LANG, { maximumFractionDigits: v < 10 ? 2 : 0 });
const quando = ts => new Date(ts * 1000).toLocaleString(LANG, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const durata = m => m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
const COSTI = t("costs.note");

function leggiIndirizzo() {
  const v = location.hash.slice(1).split("/")[0];
  if (VISTE[v]) vista = v;
}
function scriviIndirizzo() { history.replaceState(null, "", `#${vista}`); }

function comandi() {
  $("viste").innerHTML = Object.entries(VISTE).map(([k, n]) => `<button type="button" data-v="${k}" aria-pressed="${k === vista}">${n}</button>`).join("");
  document.querySelectorAll("[data-v]").forEach(b => b.onclick = () => { vista = b.dataset.v; scriviIndirizzo(); comandi(); load(); });
}

// Selettore progetto nell'header: l'elenco arriva dal server insieme ai dati (sempre tutti i progetti).
function montaProgetto(elenco) {
  if (prog && !elenco.includes(prog)) prog = "";
  $("progetto").innerHTML = `<select aria-label="${t("proj.aria")}" data-k="progetto"><option value="">${t("proj.all")}</option>${elenco.map(p => `<option value="${esc(p)}"${p === prog ? " selected" : ""}>${esc(p)}</option>`).join("")}</select>`;
  $("progetto").firstChild.onchange = e => { localStorage.progetto = prog = e.target.value; load(); };
}

async function load() {
  const q = new URLSearchParams({ vista });
  if (prog) q.set("progetto", prog);
  const f = filtro();
  if (f.da) { q.set("da", f.da); q.set("a", f.a); }
  if (!dati) $("vista").innerHTML = `<section class="wide">${caricamento(t("load.data"))}</section>`;
  const mio = ++load.n; // se cambi vista mentre carica, vale l'ultima richiesta
  try {
    const r = await fetch("/api/analisi?" + q);
    const d = await r.json();
    if (mio !== load.n) return;
    if (!r.ok) throw new Error(d.errore);
    dati = d;
    if (vista === "token") tempo = await fetch("/api").then(r => r.json()).catch(() => null);
    if (mio !== load.n) return;
    keepFocus(() => { montaProgetto(d.elenco_progetti || []); RENDER[vista](d); });
  } catch (e) {
    if (mio === load.n) $("vista").innerHTML = `<section class="wide"><p class="status bad">${t("err.read", { m: esc(e.message) })}</p></section>`;
  }
}
load.n = 0;

// Sezione con titolo, icona e corpo.
const sez = (id, icona, titolo, corpo, extra = "", cls = "wide") =>
  `<section class="${cls}" aria-labelledby="h-${id}"><div class="top"><h2 id="h-${id}"><svg class="ico" aria-hidden="true"><use href="#i-${icona}"/></svg>${titolo}</h2>${extra}</div>${corpo}</section>`;
const nota = t => `<aside class="tips"><svg class="ico" aria-hidden="true"><use href="#i-bulb"/></svg><p>${t}</p></aside>`;

// Pannello a bordo colorato (stile codeburn): ac = nome del colore d'accento (--c-<ac>).
const pan = (id, titolo, corpo, ac, extra = "", cls = "") =>
  `<section class="pan ${cls}" style="--ac:var(--c-${ac})" aria-labelledby="h-${id}"><div class="top"><h2 id="h-${id}">${titolo}</h2>${extra}</div>${corpo}</section>`;

// Classifica a barre con gradiente: la barra mostra la fetta di gradiente fino alla sua lunghezza.
function classifica(id, titolo, righe, ac) {
  if (!righe.length) return "";
  const v = r => r.costo || r.totale || 0, max = Math.max(...righe.map(v), 1e-9);
  return pan(id, titolo, `<ol class="rank">${righe.slice(0, 8).map(r => { const w = Math.max(1, v(r) / max * 100);
    return `<li><span class="n" title="${esc(r.k)}">${esc(r.k)}</span><span class="bw" aria-hidden="true"><i style="width:${w}%;background-size:${(1e4 / w).toFixed(0)}% 100%"></i></span>`
      + `<span class="val">${r.senza_prezzo && !r.costo ? t("noprice") : usd(r.costo)}<small>${tk(r.totale)}</small></span></li>`; }).join("")}</ol>`, ac, `<span class="meta">${t("rank.meta")}</span>`);
}

// Tabella ordinabile: cols = [{k, lab, f(riga) → html, l: allinea a sinistra, link: apre il dettaglio, def: ordine iniziale}].
function tabella(el, id, cols, righe, apri) {
  const st = el._sort ||= { k: (cols.find(c => c.def) || cols[0]).k, dir: -1 };
  const ord = [...righe].sort((a, b) => ((a[st.k] ?? -1) > (b[st.k] ?? -1) ? 1 : (a[st.k] ?? -1) < (b[st.k] ?? -1) ? -1 : 0) * st.dir);
  const freccia = k => st.k === k ? (st.dir < 0 ? " ↓" : " ↑") : "";
  el.innerHTML = `<div class="tw"><table class="t"><thead><tr>${cols.map(c => `<th scope="col" class="${c.l ? "l" : ""}" aria-sort="${st.k === c.k ? (st.dir < 0 ? "descending" : "ascending") : "none"}">`
    + `<button type="button" data-s="${c.k}" data-k="${id}:${c.k}">${c.lab}${freccia(c.k)}</button></th>`).join("")}</tr></thead><tbody>${ord.map(r => `<tr>${cols.map(c =>
      `<td class="${c.l ? "l" : ""}">${c.link ? `<button type="button" class="lnk" data-i="${righe.indexOf(r)}" data-k="${id}:r${righe.indexOf(r)}">${c.f(r)}</button>` : c.f(r)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  el.querySelectorAll("[data-s]").forEach(b => b.onclick = () => { st.dir = st.k === b.dataset.s ? -st.dir : -1; st.k = b.dataset.s; keepFocus(() => tabella(el, id, cols, righe, apri)); });
  if (apri) el.querySelectorAll("[data-i]").forEach(b => b.onclick = () => apri(righe[b.dataset.i]));
}

// ---------- Token ----------
function giorniPieni(g) {
  // I giorni senza trascrizioni restano nel grafico come vuoti: saltarli farebbe sembrare vicini giorni lontani.
  if (g.length < 2) return g;
  const per = Object.fromEntries(g.map(r => [r.k, r])), out = [];
  for (const d = new Date(g[0].k + "T12:00"), fine = new Date(g.at(-1).k + "T12:00"); d <= fine; d.setDate(d.getDate() + 1)) {
    const k = ymd(d);
    out.push(per[k] || { k, vuoto: true, input: 0, output: 0, cache_scritta: 0, cache_letta: 0, totale: 0, costo: 0, chiamate: 0 });
  }
  return out;
}

function vToken(d) {
  const r = d.riepilogo, p = d.precedente;
  // il confronto vale solo se il periodo prima ha dati per almeno metà dei suoi giorni (le trascrizioni vecchie vengono cancellate)
  const ok = p && p.giorni >= giorniDi(filtro()) / 2;
  const delta = (a, b) => ok && b ? ` · ${a >= b ? "+" : "−"}${Math.round(Math.abs(a - b) / b * 100)}% ${t("kpi.vsprev")}` : "";
  const kpis = [
    kpi("costo", t("kpi.cost"), usd(r.costo), "", `${t("kpi.apiprice")}${delta(r.costo, p?.costo)}`),
    kpi("token", "Token", tk(r.totale), "", `${tk(r.output)} output${delta(r.totale, p?.totale)}`),
    kpi("chiamate", t("kpi.calls"), nf(r.chiamate), "", t("kpi.sessions", { n: r.sessioni, v: nf(r.sessioni) })),
    kpi("riletture", t("kpi.rereads"), `${f1(r.riletture)}×`, "", t("kpi.ctx", { v: tk(r.contesto_medio) }), "", "",
      t("kpi.rereads.tip")),
  ].join("");
  const senza = r.senza_prezzo ? " " + t("noprice.note", { n: r.senza_prezzo, v: nf(r.senza_prezzo) }) : "";
  // dati dei limiti settimanali nel periodo scelto (solo senza filtro progetto)
  const f = filtro(), inF = x => dentro(f, x.data);
  const tm = tempo && !prog ? { ...tempo, giornaliero: (tempo.giornaliero || []).filter(inF), token: { ...tempo.token, giornaliero: (tempo.token?.giornaliero || []).filter(inF) } } : null;
  const tpp = tm ? tokPerPoint(tm) : null, n = { punti: tm?.giornaliero.length ?? 0, ratio: tpp?.rows.length ?? 0 };
  const motivo = k => k !== "punti" && k !== "ratio" ? "" : !tm ? t("md.na") : n[k] < 3 ? t("md.need3", { n: n[k] }) : "";
  if (motivo(modo)) modo = "token";
  const giorni = giorniPieni(d.giorni), costo = modo === "costo";
  const modi = `<div class="vtabs" role="group" aria-label="${t("md.aria")}">${MODI.map(([k, nome]) => `<button type="button" data-m="${k}" data-k="m:${k}" aria-pressed="${k === modo}"${motivo(k) ? ` disabled title="${motivo(k)}"` : ""}>${nome}</button>`).join("")}</div>`;
  const basis = tpp?.rows.length === 1 ? t("tpp.one") : tpp?.basis; // stima su pochi giorni: nessun grassetto, e lo dice
  const consiglio = tpp?.avg == null ? "" : nota(t("tpp.note", { v: tpp.rows.length >= 3 ? `<b>${tk(tpp.avg)} token</b>` : `${tk(tpp.avg)} token`, basis }));
  $("vista").innerHTML = `<div class="pans">`
    + pan("riep", t("p.summary"), `<dl class="kpis">${kpis}</dl><p class="status">${COSTI + senza}</p>`, "arancio", "", "full")
    + pan("giorni", t("p.perday"), `<p class="status" id="g-msg"></p><div class="chart" id="ch-giorni"></div>${consiglio}`, "blu", modi, "span2")
    + `<div class="stack">${classifica("mod", t("p.model"), d.modelli, "magenta")}${classifica("prog", t("p.project"), d.progetti, "verde")}</div>`
    + `<div class="rkrow">${classifica("ramo", t("p.branch"), d.branch, "ciano")}${classifica("skill", "Skill", d.skill, "viola")}${classifica("mcp", t("p.mcp"), d.mcp, "arancio")}</div></div>`;
  document.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { modo = b.dataset.m; keepFocus(() => vToken(d)); });
  const el = $("ch-giorni");
  if (modo === "ratio" || modo === "punti") {
    $("g-msg").textContent = t(modo === "ratio" ? "g.ratio" : "g.points");
    return modo === "ratio" ? bars(el, tpp.rows, tk, t("u.tpp"), t("lab.tpp"))
      : bars(el, tm.giornaliero.map(r => ({ data: r.data, v: r.punti })), f1, t("u.points"), t("lab.points"));
  }
  const pieni = giorni.filter(x => !x.vuoto);
  $("g-msg").textContent = pieni.length ? t(costo ? "g.cost" : "g.tokens", { n: pieni.length }) : "";
  const nodata = `<br><span class='q'>${t("g.notr")}</span>`;
  const rows = giorni.map(g => ({
    data: g.k, v: costo ? g.costo : g.totale,
    ...(costo ? {} : { parts: TOK_PARTS.map(([c, , k]) => ({ c, v: g[k] || 0 })) }),
    tip: g.vuoto ? nodata : `<br>${costo ? `${tk(g.totale)} token` : t("g.costis", { v: usd(g.costo) })}<br><span class='q'>${t("g.click")}</span>`,
    detail: g.vuoto ? `<p>${t("g.empty")}</p>`
      : tokDetail(g, 0) + `<p class="q">${t("g.estcost", { v: usd(g.costo) })}</p>`,
  }));
  rows.length ? bars(el, rows, costo ? usd : tk, costo ? "$" : "token", t(costo ? "lab.cost" : "lab.tokens"))
    : el.textContent = t("g.none");
}

// ---------- Sessioni ----------
const COL_SES = [
  { k: "inizio", lab: t("c.start"), l: true, link: true, f: r => quando(r.inizio) },
  { k: "progetto", lab: t("p.project"), l: true, f: r => esc(r.progetto) },
  { k: "branch", lab: t("c.branch"), l: true, f: r => esc(r.branch || "–") },
  { k: "durata_min", lab: t("c.duration"), f: r => durata(r.durata_min) },
  { k: "chiamate", lab: t("kpi.calls"), f: r => nf(r.chiamate) },
  { k: "quota_subagent", lab: "Subagent", f: r => `${Math.round(r.quota_subagent * 100)}%` },
  { k: "contesto_max", lab: t("c.ctxmax"), f: r => tk(r.contesto_max) },
  { k: "costo", lab: t("c.cost"), def: true, f: r => r.senza_prezzo && !r.costo ? "–" : usd(r.costo) },
];

function vSessioni(d) {
  $("vista").innerHTML = `<div class="pans">` + pan("ses", t("vw.sessioni"), `<p class="status">${t("ses.intro", { n: d.sessioni.length, v: nf(d.sessioni.length) })}</p><div id="t-ses"></div>` + nota(COSTI), "blu", "", "full") + `</div>`;
  tabella($("t-ses"), "ses", COL_SES, d.sessioni, apriSessione);
}

async function apriSessione(s) {
  const dlg = $("dlg");
  $("dlg-title").textContent = `${s.progetto} · ${quando(s.inizio)}`;
  $("dlg-body").innerHTML = caricamento(t("load.ses"));
  dlg.classList.add("larga");
  dlg.append(tip); // il tooltip deve stare nel popup, altrimenti resta sotto
  dlg.showModal();
  const d = await (await fetch("/api/analisi?" + new URLSearchParams({ vista: "sessioni", sessione: s.k }))).json();
  const c = d.curva.map(([t, ctx]) => [t * 1000, ctx]);
  $("dlg-body").innerHTML = `<p class="q">${t("ses.sum", { n: d.turni, v: nf(d.turni), c: nf(s.chiamate), d: durata(s.durata_min) })}`
    + ` ${t("ses.thresh")}</p><div class="chart" id="ch-ses"></div>`
    + (d.tool.length ? `<div id="t-ses-tool"></div>` : "");
  if (c.length > 1) {
    const x0 = c[0][0], x1 = Math.max(c.at(-1)[0], x0 + 6e4), fmt = x => new Date(x).toLocaleString(LANG, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    lines($("ch-ses"), { x0, x1, fmt, yfmt: tk, unit: t("ses.unit"), label: t("ses.label", { v: tk(s.contesto_max) }),
      ticks: [0, .25, .5, .75].map(f => { const x = x0 + (x1 - x0) * f; return [x, fmt(x)]; }),
      ref: { v: 150000, label: "150k" },
      series: [{ cls: "reale", name: t("ses.ctx"), pts: c, fmt: v => `${nf(Math.round(v))} token` }] });
  } else $("ch-ses").textContent = t("ses.one");
  if (d.tool.length) tabella($("t-ses-tool"), "sest", [
    { k: "k", lab: "Tool", l: true, f: r => esc(r.k) }, { k: "chiamate", lab: t("kpi.calls"), f: r => nf(r.chiamate) },
    { k: "token", lab: "Token", def: true, f: r => tk(r.token) }, { k: "errori", lab: t("c.errors"), f: r => nf(r.errori) }], d.tool);
}
$("dlg").addEventListener("close", () => { $("dlg").classList.remove("larga"); document.body.append(tip); tip.hidden = true; });

// ---------- Tool e attività ----------
const COL_TOOL = [
  { k: "k", lab: "Tool", l: true, f: r => esc(r.k) },
  { k: "chiamate", lab: t("kpi.calls"), f: r => nf(r.chiamate) },
  { k: "token", lab: t("c.tokctx"), def: true, f: r => tk(r.token) },
  { k: "medi", lab: t("c.avg"), f: r => tk(r.medi) },
  { k: "errori", lab: t("c.failed"), f: r => r.chiamate ? `${Math.round(r.errori / r.chiamate * 100)}%` : "–" },
  { k: "grossi", lab: t("c.over10k"), f: r => nf(r.grossi) },
];

function vTool(d) {
  const a = d.attivita, one = a.one_shot;
  const cat = a.categorie.filter(c => c.turni).map(c => ({ ...c, k: `${t("act." + c.k)} · ${t("turns", { n: c.turni, v: nf(c.turni) })}` }));
  const verdetto = `<p class="status verdict">${one == null ? t("act.nochange") : t("act.oneshot", { p: Math.round(one * 100), n: a.turni_modifica, v: nf(a.turni_modifica) })}</p>`;
  $("vista").innerHTML = `<div class="pans">`
    + pan("att", t("p.activity"), verdetto + nota(t("act.note") + " " + COSTI), "verde", "", "span2")
    + classifica("cat", t("p.costbytype"), cat, "arancio")
    + pan("tool", t("p.toolctx"),
      `<p class="status">${t("tool.intro")}</p><div id="t-tool"></div>`, "ciano", "", "full") + `</div>`;
  tabella($("t-tool"), "tool", COL_TOOL, d.tool.slice(0, 40));
}

// ---------- Ottimizza ----------
function vOttimizza(d) {
  const voce = o => { const p = { ...o.p, v: nf(o.p.n ?? 0) };
    return `<article class="ott"><h3>${esc(t("opt." + o.id + ".t"))}</h3><p>${esc(t("opt." + o.id + ".x", p))}</p><p><b>${t("opt.todo")}</b> ${esc(t("opt." + o.id + ".a"))}</p>`
    + `<p class="gain">${[o.token != null ? t("opt.about", { v: tk(o.token) }) : "", o.costo != null ? usd(o.costo) : ""].filter(Boolean).join(" · ")}</p>`
    + (o.voci.length ? `<ul class="voci">${o.voci.map(v => `<li>${esc(v.n != null ? t("opt." + o.id + ".i", { k: v.k, n: v.n }) : v.k)}${v.v != null ? ` <small>${tk(v.v)} token</small>` : ""}</li>`).join("")}</ul>` : "") + `</article>`; };
  $("vista").innerHTML = `<div class="pans">` + pan("ott", t("p.waste"),
    d.voci.length ? d.voci.map(voce).join("") + nota(t("opt.note") + " " + COSTI)
      : `<p class="status">${t("opt.none")}</p>`, "verde", "", "full") + `</div>`;
}

const RENDER = { token: vToken, sessioni: vSessioni, tool: vTool, ottimizza: vOttimizza };
addEventListener("hashchange", () => { leggiIndirizzo(); comandi(); load(); }); // indietro/avanti e collegamenti diretti
leggiIndirizzo(); comandi(); montaFiltro(load); load();
setInterval(() => { if (!$("dlg").open && !document.hidden) load(); }, 120000);
