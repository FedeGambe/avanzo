// Struttura comune delle pagine: in alto marchio, nome pagina e filtri; sotto, il menu per cambiare pagina.
// <header data-filtro data-progetto> dice quali filtri servono; il nome pagina è il testo già dentro l'header.
(() => {
  const ico = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const PAG = [
    ["/", "Dashboard", "blu", ico('<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/>')],
    ["/analisi", "Analisi", "arancio", ico('<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>')],
    ["/impostazioni", "Impostazioni", "verde", ico('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>')],
  ];
  const h = document.querySelector("header"), cur = PAG.find(p => p[0] === location.pathname) || PAG[0];
  h.innerHTML = `<div class="brand"><img class="pos" src="/logo-orizzontale.svg" alt="Tempo" width="95" height="22"><img class="neg" src="/logo-orizzontale-negativo.svg" alt="" width="95" height="22">`
    + `<h1>${cur[1]}</h1></div><div class="ctl">${"filtro" in h.dataset ? '<div class="filtro" id="filtro"></div>' : ""}${"progetto" in h.dataset ? '<div id="progetto"></div>' : ""}</div>`;
  const faccia = p => `${p[3]}<span>${p[1]}</span>`;
  h.insertAdjacentHTML("afterend", `<nav class="dock" aria-label="Pagine"><ul>${PAG.map(p =>
    `<li style="--c:var(--c-${p[2]})"><a href="${p[0]}"${p === cur ? ' aria-current="page"' : ""}><span class="f">${faccia(p)}</span><span class="b" aria-hidden="true">${faccia(p)}</span></a></li>`).join("")}</ul></nav>`);
})();
