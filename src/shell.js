// Struttura comune delle pagine: in alto marchio, nome pagina e filtri; sotto, il menu per cambiare pagina.
// <header data-fresh data-filtro data-progetto> dice cosa serve a destra nell'header (freschezza dei dati, filtro periodo, filtro progetto).
// Forme del marchio riusate nell'interfaccia: stesse misure di brand/genera.py (BODY e BARS), griglia 64.
const SEGNO = {
  corpo: "M2 21C2 12.5 7 8 14.5 8C22.5 8 25.5 17 34.5 17C41.5 17 43.500 12.5 50 12.5C57 12.5 62 17 62 24V45A13 13 0 0 1 49 58H15A13 13 0 0 1 2 45Z",
  barre: [13, 20, 27, 20, 13].map((x, i) => `<rect x="${x}" y="${(22.6 + 6.1 * i).toFixed(1)}" width="14" height="4.8" rx="2.4" style="--i:${i}"/>`).join(""),
  cursore: '<rect class="cur" x="33" y="47" width="18" height="4.8" rx="2.4" style="--i:5"/>',
};
// Livello: il marchio si svuota con il consumo. pct = usato (null: nessun dato), cls = stato, che colora solo il cursore.
function livello(el, pct, cls = "") {
  const id = el.id + "-m", r = pct == null ? 0 : Math.max(0, Math.min(100, 100 - pct)) / 100, y = 58 - 50 * r;
  // pieno: il corpo intero, con la sua cresta; sotto, un'onda al livello rimasto
  const onda = r === 0 ? "" : r === 1 ? "M0 0H64V64H0Z" : `M0 ${y}C10 ${y - 4} 20 ${y - 4} 32 ${y}S54 ${y + 4} 64 ${y}V64H0Z`;
  el.innerHTML = `<svg viewBox="2 8 60 50" aria-hidden="true"><mask id="${id}"><rect width="64" height="64" fill="#fff"/><g fill="#000">${SEGNO.barre}${SEGNO.cursore}</g></mask>`
    + `<clipPath id="${id}c"><path d="${onda}"/></clipPath><g mask="url(#${id})"><path class="vuoto" d="${SEGNO.corpo}"/><path class="pieno" clip-path="url(#${id}c)" d="${SEGNO.corpo}"/></g>${SEGNO.cursore}</svg>`;
  el.className = `livello ${cls}`;
  const testo = pct == null ? t("lv.nodata") : t("lv.left", { n: Math.round(100 * r) });
  el.setAttribute("aria-label", testo);
  el.dataset.tip = `<b>${testo}</b>`;
}
// Caricamento: le barre del prompt si accendono in sequenza, il cursore per ultimo.
const caricamento = testo => `<div class="carica" role="status"><svg viewBox="12 21 40 32" aria-hidden="true">${SEGNO.barre}${SEGNO.cursore}</svg><span>${testo}</span></div>`;

(() => {
  const ico = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const PAG = [
    ["/", t("nav.dashboard"), ico('<path d="M3 9C3 6 5 4 7.5 4C11 4 10.500 7 13.500 7C16 7 16 5.500 18 5.500C20 5.500 21 7.500 21 9.500V16a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M8 11.5h3M13 15.500h3"/>')],
    ["/analisi", t("nav.analisi"), ico('<path d="M4 5h6M8 9.700h6M12 14.300h8M6 19h6"/>')],
    ["/impostazioni", t("nav.impostazioni"), ico('<path d="M3 7h8M18 7h3M3 17h3M13 17h8"/><circle cx="14.500" cy="7" r="2.500"/><circle cx="9.500" cy="17" r="2.500"/>')],
  ];
  // Header unico: marchio, pagine, poi (a destra) freschezza dei dati e filtri, solo dove servono (data-fresh, data-filtro, data-progetto).
  const h = document.querySelector("header"), cur = PAG.find(p => p[0] === location.pathname) || PAG[0];
  h.innerHTML = `<a class="brand" href="/"><img class="pos" src="/logo-orizzontale.svg" alt="Avanzo"><img class="neg" src="/logo-orizzontale-negativo.svg" alt=""></a>`
    + `<nav class="tabs" aria-label="${t("nav.aria")}">${PAG.map(p => `<a href="${p[0]}"${p === cur ? ' aria-current="page"' : ""}>${p[2]}<span>${p[1]}</span></a>`).join("")}</nav>`
    + `<div class="ctl">${"fresh" in h.dataset ? `<span class="fresh" id="fresh">${t("fresh.wait")}</span>` : ""}${"filtro" in h.dataset ? '<div class="filtro" id="filtro"></div>' : ""}${"progetto" in h.dataset ? '<div id="progetto"></div>' : ""}</div>`
    + `<h1 class="sr">${cur[1]}</h1>`;
  // piede: l'onda del marchio chiude ogni pagina
  document.querySelector("main").insertAdjacentHTML("afterend", `<footer class="piede"><svg viewBox="0 0 1280 120" preserveAspectRatio="none" aria-hidden="true"><path class="o1" d="M0 56C150 0 270 0 400 38C560 84 700 98 860 72C1010 48 1120 44 1280 74V120H0Z"/><path class="o2" d="M0 92C170 40 300 46 430 76C600 112 740 116 900 96C1050 80 1150 82 1280 100V120H0Z"/></svg><p>Avanzo<i></i><span>Claude usage monitor</span></p></footer>`);
})();
