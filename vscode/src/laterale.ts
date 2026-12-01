// Barra laterale: poco spazio, quindi niente iframe. Due indicatori, un menu corto. I dati arrivano dall'estensione
// (che già li legge per la status bar); la pagina non fa rete e non ha mai HTML da dati: solo textContent.
import { randomBytes } from 'node:crypto'
import * as vscode from 'vscode'

export type Dati = {
  sessione?: { pct: number; reset: string; esaurito_il: string | null }
  settimana?: { pct: number; reset: string; esaurito_il: string | null; previsto_al_reset: number; ritmo_ora: number; budget_ora: number; consumo?: [string, number][] }
  token?: { oggi?: { totale: number }; giornaliero?: { data: string; totale: number }[] }
}
/** Gli unici messaggi che la pagina può mandare: tutto il resto viene ignorato. */
export type Messaggio = { t: 'open'; page: '' | 'analisi' | 'impostazioni' } | { t: 'refresh' }

const PAGINE = new Set(['', 'analisi', 'impostazioni'])
export function messaggioValido(m: unknown): Messaggio | null {
  const x = m as { t?: unknown; page?: unknown } | null
  if (x?.t === 'refresh') return { t: 'refresh' }
  if (x?.t === 'open' && typeof x.page === 'string' && PAGINE.has(x.page)) return { t: 'open', page: x.page as '' | 'analisi' | 'impostazioni' }
  return null
}

const LABEL = {
  it: { sess: 'Sessione 5h', week: 'Settimana', tok: 'Token oggi', ideal: 'Ideale a questo punto', pace: 'Passo', avg: 'media settimana', budget: 'budget', last: 'ultima ora', ph: '%/h', h3: 'Ultime 3 ore', d7: 'Token, 7 giorni', nodata: 'Nessun dato: scrivi un messaggio in Claude Code.', reset: 'si azzera tra', runs: 'finisci', ok: 'nel budget',
    atReset: 'al reset', off: 'Server non raggiungibile', dash: 'Dashboard', ana: 'Analisi', set: 'Impostazioni', ref: 'Aggiorna', d: 'g' },
  en: { sess: '5h session', week: 'Week', tok: 'Tokens today', ideal: 'Ideal at this point', pace: 'Pace', avg: 'week average', budget: 'budget', last: 'last hour', ph: '%/h', h3: 'Last 3 hours', d7: 'Tokens, 7 days', nodata: 'No data yet: send a message in Claude Code.', reset: 'resets in', runs: 'runs out', ok: 'within budget',
    atReset: 'at reset', off: 'Server not reachable', dash: 'Dashboard', ana: 'Analysis', set: 'Settings', ref: 'Refresh', d: 'd' },
}

function pagina(nonce: string): string {
  const L = vscode.env.language.startsWith('it') ? LABEL.it : LABEL.en
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
:root{--t:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 7' preserveAspectRatio='none'%3E%3Crect width='9.6' height='7' rx='3'/%3E%3C/svg%3E")}
body{margin:0;padding:6px 12px 12px;font:13px var(--vscode-font-family);color:var(--vscode-foreground)}
.c{margin:10px 0 16px}.h{font-size:11px;letter-spacing:.04em;text-transform:uppercase;opacity:.7}
.v{font-size:26px;font-weight:600;line-height:1.2;margin:2px 0 4px}
.mk{position:relative}.mk b{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;border-radius:1px;background:var(--vscode-foreground,#222);opacity:.85;box-shadow:0 0 0 1px var(--vscode-sideBar-background,transparent)}
.m{height:6px;background:var(--vscode-editorWidget-border,rgba(128,128,128,.3));-webkit-mask:var(--t) 0 0/calc(100%/var(--n,10)) 100%;mask:var(--t) 0 0/calc(100%/var(--n,10)) 100%;overflow:hidden}
.m i{display:block;height:100%;width:0;border-radius:3px}
.s{font-size:12px;opacity:.75;margin-top:5px}
hr{border:0;border-top:1px solid var(--vscode-editorWidget-border,rgba(128,128,128,.3));margin:14px 0 6px}
button{display:flex;justify-content:space-between;align-items:center;width:100%;margin:0;padding:6px 4px;background:none;border:0;border-radius:3px;color:var(--vscode-foreground);font:inherit;text-align:left;cursor:pointer}
button:hover{background:var(--vscode-list-hoverBackground)}button:focus-visible{outline:1px solid var(--vscode-focusBorder)}
svg.g{display:block;width:100%;height:36px;margin-top:6px;overflow:visible}
.g polyline{fill:none;stroke:var(--vscode-charts-orange,#e8743b);stroke-width:2;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.g line{stroke:var(--vscode-descriptionForeground,#888);stroke-width:1;stroke-dasharray:2 3;vector-effect:non-scaling-stroke}
.g rect{fill:var(--vscode-charts-blue,#3b8eea);opacity:.55}.g rect.o{opacity:1;fill:var(--vscode-charts-orange,#e8743b)}
button span{opacity:.5}#off{display:none;color:var(--vscode-errorForeground);margin:12px 0}
</style></head><body>
<p id="off">${L.off}</p>
<div id="main">
  <div class="c" id="sess"><div class="h">${L.sess}</div><div class="v">–</div><div class="mk"><div class="m"><i></i></div><b></b></div><div class="s"></div></div>
  <div class="c" id="week"><div class="h">${L.week}</div><div class="v">–</div><div class="mk"><div class="m"><i></i></div><b></b></div><div class="s"></div></div>
  <div class="c" id="pace"><div class="h">${L.pace}</div><div class="v">–</div><div class="s"></div><svg class="g" id="g3" viewBox="0 0 200 36" preserveAspectRatio="none" aria-label="${L.h3}"></svg></div>
  <div class="c" id="tok"><div class="h">${L.tok}</div><div class="v">–</div><svg class="g" id="g7" viewBox="0 0 140 36" preserveAspectRatio="none" aria-label="${L.d7}"></svg></div>
</div>
<hr>
<button data-go=""><b>${L.dash}</b><span>›</span></button>
<button data-go="analisi">${L.ana}<span>›</span></button>
<button data-go="impostazioni">${L.set}<span>›</span></button>
<button id="r">${L.ref}<span>↻</span></button>
<script nonce="${nonce}">
const vs = acquireVsCodeApi(), $ = id => document.getElementById(id), L = ${JSON.stringify(L)};
const dur = ms => { const m = Math.max(0, Math.round(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? d + L.d + ' ' + h + 'h' : h ? h + 'h ' + m % 60 + 'm' : m + 'm'; };
const giorno = iso => new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const tk = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'G' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
const colore = p => p >= 90 ? 'var(--vscode-charts-red, #f14c4c)' : p >= 70 ? 'var(--vscode-charts-yellow, #cca700)' : 'var(--vscode-charts-green, #3fb950)';
function indicatore(id, d, sotto, durata) { // durata del periodo in ms: la barra verticale è dov'è il tempo trascorso (uso ideale, lineare)
  const el = $(id), v = el.querySelector('.v'), m = el.querySelector('.m'), i = m.firstElementChild, s = el.querySelector('.s'), b = el.querySelector('.mk b');
  if (!d) { v.textContent = '–'; i.style.width = '0'; b.style.display = 'none'; s.textContent = L.nodata; return; }
  const at = Math.min(100, Math.max(0, (Date.now() - (new Date(d.reset) - durata)) / durata * 100));
  b.style.display = ''; b.style.left = at + '%'; b.title = L.ideal + ': ' + Math.round(at) + '%';
  v.textContent = Math.round(d.pct) + '%'; i.style.width = Math.min(100, d.pct) + '%'; i.style.background = colore(d.pct);
  s.textContent = sotto(d);
  m.style.setProperty('--n', Math.max(12, Math.round(m.clientWidth / 9))); // tacche di misura fissa: se la barra è larga, più tacche
}
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, a) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
function linea(svg, punti, rif) { // [[ms, valore]]: ultime 3 ore, con la linea del budget
  svg.replaceChildren(); if (punti.length < 2) return;
  const t0 = punti[0][0], t1 = punti[punti.length - 1][0], max = Math.max(rif || 0, ...punti.map(p => p[1]), 1) * 1.15;
  const X = t => 200 * (t - t0) / Math.max(1, t1 - t0), Y = v => 34 - 32 * v / max;
  if (rif != null) svg.append(el('line', { x1: 0, x2: 200, y1: Y(rif), y2: Y(rif) }));
  svg.append(el('polyline', { points: punti.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ') }));
}
function barre(svg, v) { // ultimi 7 giorni, l'ultimo evidenziato
  svg.replaceChildren(); if (!v.length) return;
  const max = Math.max(...v, 1), w = 140 / v.length;
  v.forEach((x, i) => { const h = Math.max(1.5, 34 * x / max); svg.append(el('rect', { x: i * w + 1, y: 35 - h, width: w - 3, height: h, rx: 1.5, class: i === v.length - 1 ? 'o' : '' })); });
}
function disegna(d) {
  $('off').style.display = d ? 'none' : 'block'; $('main').style.display = d ? 'block' : 'none';
  if (!d) return;
  indicatore('sess', d.sessione, x => x.esaurito_il ? L.runs + ' ' + giorno(x.esaurito_il) : L.reset + ' ' + dur(new Date(x.reset) - Date.now()), 5 * 36e5);
  indicatore('week', d.settimana, x => x.esaurito_il ? L.runs + ' ' + giorno(x.esaurito_il) : L.ok + ' · ' + L.atReset + ' ~' + Math.round(x.previsto_al_reset) + '%', 7 * 864e5);
  const w = d.settimana, p = $('pace'), pv = p.querySelector('.v');
  if (w) {
    const ult = w.consumo && w.consumo.length ? w.consumo[w.consumo.length - 1][1] : null;
    pv.textContent = (Math.round(w.ritmo_ora * 10) / 10) + ' ' + L.ph; pv.style.color = w.ritmo_ora > w.budget_ora ? 'var(--vscode-charts-yellow, #cca700)' : '';
    p.querySelector('.s').textContent = L.avg + ' · ' + L.budget + ' ' + w.budget_ora.toFixed(1) + (ult == null ? '' : ' · ' + L.last + ' ' + ult.toFixed(1));
    const da = Date.now() - 3 * 36e5;
    linea($('g3'), (w.consumo || []).map(x => [new Date(x[0]).getTime(), x[1]]).filter(x => x[0] >= da), w.budget_ora);
  } else { pv.textContent = '–'; p.querySelector('.s').textContent = L.nodata; $('g3').replaceChildren(); }
  const t = d.token && d.token.oggi; $('tok').querySelector('.v').textContent = t ? tk(t.totale) : '–';
  barre($('g7'), ((d.token && d.token.giornaliero) || []).slice(-7).map(x => x.totale));
}
let ultimo = null;
addEventListener('message', e => { if (e.data && e.data.t === 'dati') { ultimo = e.data.d; disegna(ultimo); } });
addEventListener('resize', () => ultimo && disegna(ultimo));
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => vs.postMessage({ t: 'open', page: b.dataset.go }));
$('r').onclick = () => vs.postMessage({ t: 'refresh' });
vs.postMessage({ t: 'refresh' });
</script></body></html>`
}

export class Laterale implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined
  private ultimo: Dati | null = null
  private onMsg: (m: Messaggio) => void

  constructor(onMsg: (m: Messaggio) => void) { this.onMsg = onMsg }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view
    view.webview.options = { enableScripts: true }
    view.webview.html = pagina(randomBytes(16).toString('hex'))
    view.webview.onDidReceiveMessage(raw => { const m = messaggioValido(raw); if (m) this.onMsg(m) })
    view.onDidDispose(() => { this.view = undefined })
    view.onDidChangeVisibility(() => { if (view.visible) void view.webview.postMessage({ t: 'dati', d: this.ultimo }) })
  }

  /** null = server non raggiungibile. */
  mostra(d: Dati | null): void {
    this.ultimo = d
    void this.view?.webview.postMessage({ t: 'dati', d })
  }
}
