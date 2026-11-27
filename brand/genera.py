"""Genera il kit logo di Tempo e la pagina delle linee guida (index.html).

Uso: python genera.py <cartella brand>      (di solito: python genera.py .)
Se passi anche il percorso di src/logo.svg come secondo argomento, aggiorna pure il favicon dell'app.
"""
import math
import sys
from pathlib import Path

OUT = Path(sys.argv[1]); OUT.mkdir(exist_ok=True)

# Palette del marchio
YELLOW, SKY, ORANGE, ACCENT, CREAM = "#FFDA44", "#7DD3FC", "#FF8C00", "#F2502A", "#F2F2F2"
INK, DARK = "#111113", "#0A0A0A"     # inchiostro (testo su chiaro) e notte (fondo scuro)

# ---- Scritta "tempo." disegnata a tratti con estremi tondi (nessun font) ----
# Leve: R = raggio delle pance (altezza delle lettere), SW = tratto, GAP = spazio tra le lettere,
# E_DEG = dove finisce la e (più alto = bocca più aperta), ARCH = raggio degli archi della m.
R, SW, GAP, E_DEG, ARCH = 13, 7, 6, 50, 8
h = SW / 2
CY = 10 + h + R
TOP, BASE = CY - R, CY + R


def f(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def build():
    x = 9                                              # t
    t = f"M{x} 4V{f(BASE - 7.5)}Q{x} {f(BASE)} {x + 7.5} {f(BASE)}H{x + 9}M{x - 5} {f(TOP)}H{x + 9}"
    right = x + 9 + h
    cx = right + GAP + h + R                           # e: barra poco sopra il centro, terminale tondo a E_DEG
    by = CY - 1.5; dx = math.sqrt(R * R - 1.5 * 1.5); a = math.radians(E_DEG)
    e = f"M{f(cx - dx)} {f(by)}H{f(cx + dx)}A{R} {R} 0 1 0 {f(cx + R * math.cos(a))} {f(CY + R * math.sin(a))}"
    right = cx + R + h
    m0 = right + GAP + h                               # m
    ay = TOP + ARCH
    m = (f"M{f(m0)} {f(BASE)}V{f(ay)}A{ARCH} {ARCH} 0 0 1 {f(m0 + 2 * ARCH)} {f(ay)}V{f(BASE)}"
         f"M{f(m0 + 2 * ARCH)} {f(ay)}A{ARCH} {ARCH} 0 0 1 {f(m0 + 4 * ARCH)} {f(ay)}V{f(BASE)}")
    right = m0 + 4 * ARCH + h
    p0 = right + GAP + h                               # p
    p = f"M{f(p0)} {f(TOP)}V{f(BASE + R)}M{f(p0)} {f(CY)}A{R} {R} 0 1 1 {f(p0 + 2 * R)} {f(CY)}A{R} {R} 0 1 1 {f(p0)} {f(CY)}"
    right = p0 + 2 * R + h
    ox = right + GAP + h                               # o
    o = f"M{f(ox)} {f(CY)}A{R} {R} 0 1 1 {f(ox + 2 * R)} {f(CY)}A{R} {R} 0 1 1 {f(ox)} {f(CY)}"
    right = ox + 2 * R + h
    dot = (right + 4 + 4.5, BASE + h - 4.5)            # punto sulla linea di base
    hl_w = m0 + 4 * ARCH + h + 2                       # evidenziatore sotto "tem"
    return " ".join([t, e, m, p, o]), dot, hl_w, math.ceil(dot[0] + 5), math.ceil(BASE + R + h + 1)


LETTERS, DOT, HL_W, WORD_W, WORD_H = build()


def word(ink, dot, x=0, y=0, s=1.0, hl=None, hl_ink=None):
    """hl = colore dell'evidenziatore; hl_ink = colore delle lettere dove passano sopra l'evidenziatore
    (serve sul fondo scuro con l'evidenziatore giallo: crema su giallo non si leggerebbe)."""
    stroke = f'fill="none" stroke-width="{SW}" stroke-linecap="round" stroke-linejoin="round"'
    rect = (f'x="-2" y="{f(CY - 3)}" width="{f(HL_W)}" height="{f(R + h + 5)}" rx="2" '
            f'transform="rotate(-1.5 {f(HL_W / 2)} {f(CY + 6)})"')
    g = f'<g transform="translate({f(x)} {f(y)}) scale({s})">'
    if hl:
        g += f'<rect {rect} fill="{hl}"/>'
    g += f'<path d="{LETTERS}" {stroke} stroke="{ink}"/>'
    if hl and hl_ink:
        g += (f'<clipPath id="hl"><rect {rect}/></clipPath>'
              f'<path d="{LETTERS}" {stroke} stroke="{hl_ink}" clip-path="url(#hl)"/>')
    return g + f'<circle cx="{f(DOT[0])}" cy="{f(DOT[1])}" r="4.5" fill="{dot}"/></g>'


# ---- Marchio: una giornata con due fasce di lavoro e la penna sull'ora attuale ----
def mark(x=0, y=0, s=1.0, sq=ACCENT, full=False, rx=14):
    """full=True: il quadrato occupa tutti i 64 px (icona app con rx=0, favicon con angoli tondi)."""
    g = f'<g transform="translate({f(x)} {f(y)}) scale({s})">'
    if sq != "none":
        g += (f'<rect x="0" y="0" width="64" height="64" rx="{rx}" fill="{sq}"/>' if full
              else f'<rect x="2" y="2" width="60" height="60" rx="{rx}" fill="{sq}"/>')
    g += (f'<rect x="12" y="15" width="40" height="12" rx="2" fill="{YELLOW}"/>'
          f'<rect x="12" y="37" width="40" height="12" rx="2" fill="{SKY}"/>'
          f'<path d="M38 10v44" stroke="{CREAM}" stroke-width="5" stroke-linecap="round"/>'
          f'<circle cx="38" cy="32" r="5" fill="{CREAM}"/>')
    return g + "</g>"


def mono_mark(color, x=0, y=0, s=1.0):
    """Un solo colore: fasce e penna ritagliate dal quadrato (trasparenti)."""
    return (f'<g transform="translate({x} {y}) scale({s})"><mask id="mono"><rect width="64" height="64" fill="#fff"/>'
            '<rect x="12" y="15" width="40" height="12" rx="2" fill="#000"/><rect x="12" y="37" width="40" height="12" rx="2" fill="#000"/>'
            '<path d="M38 10v44" stroke="#fff" stroke-width="9" stroke-linecap="round"/>'
            '<path d="M38 10v44" stroke="#000" stroke-width="5" stroke-linecap="round"/><circle cx="38" cy="32" r="5" fill="#000"/></mask>'
            f'<rect x="2" y="2" width="60" height="60" rx="14" fill="{color}" mask="url(#mono)"/></g>')


def svg(w, hgt, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {hgt}" role="img" aria-label="Tempo">'
            f"<title>Tempo</title>{body}</svg>\n")


# Composizioni
TY = round(32 - CY, 2)                       # scritta centrata sul marchio
LW, LH = 80 + WORD_W, max(64, round(TY + WORD_H))
VW, VX, VH = WORD_W, round((WORD_W - 64) / 2), 88 + WORD_H


def oriz(**w):
    return svg(LW, LH, mark() + word(x=80, y=TY, **w))


def vert(**w):
    return svg(VW, VH, mark(VX, 0) + word(y=88, **w))


def scritta(**w):
    return svg(WORD_W, WORD_H, word(**w))


# Varianti della scritta per fondo: (suffisso, nome, argomenti)
LIGHT = [("", "Semplice", dict(ink=INK, dot=ACCENT)),
         ("-evidenziatore-giallo", "Evidenziatore giallo", dict(ink=INK, dot=ACCENT, hl=YELLOW)),
         ("-evidenziatore-azzurro", "Evidenziatore azzurro", dict(ink=INK, dot=ACCENT, hl=SKY))]
DARKV = [("-negativo", "Semplice", dict(ink=CREAM, dot=YELLOW)),
         ("-negativo-evidenziatore-giallo", "Evidenziatore giallo", dict(ink=CREAM, dot=YELLOW, hl=YELLOW, hl_ink=DARK)),
         ("-negativo-evidenziatore-arancio", "Evidenziatore arancio", dict(ink=CREAM, dot=YELLOW, hl=ACCENT, hl_ink=DARK))]

# Kit: categoria -> lista di (file, nome, fondo "l"/"d"/"ld", svg)
KIT = {}
KIT["marchio"] = [("tempo-marchio.svg", "Marchio", "ld", svg(64, 64, mark()))]
for kind, fn in (("orizzontale", oriz), ("verticale", vert), ("scritta", scritta)):
    KIT[kind] = ([(f"tempo-{kind}{suf}.svg", name, "l", fn(**a)) for suf, name, a in LIGHT] +
                 [(f"tempo-{kind}{suf}.svg", name, "d", fn(**a)) for suf, name, a in DARKV])
KIT["mono"] = [
    ("tempo-marchio-mono-scuro.svg", "Marchio, inchiostro", "l", svg(64, 64, mono_mark(INK))),
    ("tempo-marchio-mono-chiaro.svg", "Marchio, crema", "d", svg(64, 64, mono_mark(CREAM))),
    ("tempo-orizzontale-mono-scuro.svg", "Orizzontale, inchiostro", "l", svg(LW, LH, mono_mark(INK) + word(INK, INK, 80, TY))),
    ("tempo-orizzontale-mono-chiaro.svg", "Orizzontale, crema", "d", svg(LW, LH, mono_mark(CREAM) + word(CREAM, CREAM, 80, TY))),
    ("tempo-scritta-mono-scuro.svg", "Scritta, inchiostro", "l", scritta(ink=INK, dot=INK)),
    ("tempo-scritta-mono-chiaro.svg", "Scritta, crema", "d", scritta(ink=CREAM, dot=CREAM)),
]
FAVICON = svg(64, 64, mark(full=True, rx=14))
KIT["icone"] = [
    ("tempo-favicon.svg", "Favicon (angoli tondi)", "ld", FAVICON),
    ("tempo-icona-app.svg", "Icona app (quadrata, a vivo)", "ld", svg(64, 64, mark(full=True, rx=0))),
    ("tempo-avatar.svg", "Avatar rotondo", "ld", svg(64, 64, f'<circle cx="32" cy="32" r="32" fill="{ACCENT}"/>' + mark(10, 10, 44 / 64, sq="none"))),
]

# Scrive i file e toglie quelli di versioni precedenti che non esistono più
written = set()
for items in KIT.values():
    for name, _, _, data in items:
        (OUT / name).write_text(data, encoding="utf-8"); written.add(name)
for old in OUT.glob("tempo-*.svg"):
    if old.name not in written:
        old.unlink()
if len(sys.argv) > 2:
    Path(sys.argv[2]).write_text(FAVICON, encoding="utf-8")

# ---- Pagina delle linee guida ----
SECTIONS = [
    ("marchio", "1 · Marchio", "Il segno principale: una giornata d'agenda con le due fasce di lavoro evidenziate "
     "(mattina gialla, pomeriggio azzurro) e la penna sull'ora attuale. Uguale su fondo chiaro e scuro."),
    ("orizzontale", "2 · Logo completo orizzontale", "Marchio e scritta affiancati: la versione da usare per prima "
     "(testate, documenti, slide). Le varianti con evidenziatore aggiungono il tratto sotto “tem”."),
    ("verticale", "3 · Logo completo verticale", "Marchio sopra la scritta, per spazi quadrati o stretti (copertine, badge)."),
    ("scritta", "4 · Solo scritta", "Quando il marchio è già presente altrove o non c'è spazio: la scritta tempo., "
     "da sola o con l'evidenziatore."),
    ("mono", "5 · Monocromo", "Un solo colore, per stampa, timbri, fondi fotografici: inchiostro su chiaro, crema su scuro."),
    ("icone", "6 · Icone", "Favicon del browser, icona d'app (quadrata a vivo: gli angoli li taglia il sistema) e avatar per i profili."),
]
PALETTE = [
    ("Giallo", YELLOW, "Evidenziatore, fascia del mattino, punto su scuro", INK),
    ("Azzurro", SKY, "Fascia del pomeriggio, evidenziatore alternativo su chiaro", INK),
    ("Arancio", ORANGE, "Accento vivo su fondo scuro, penna dei grafici", INK),
    ("Arancio Claude", ACCENT, "Quadrato del marchio, punto su chiaro, accento", INK),
    ("Bianco caldo", CREAM, "Scritta e penna su scuro, carta del tema chiaro", INK),
    ("Inchiostro", INK, "Testo e scritta su chiaro", CREAM),
    ("Notte", DARK, "Fondo scuro", CREAM),
]
BGNAME = {"l": "su chiaro", "d": "su scuro"}


def rgb(hx):
    return ", ".join(str(int(hx[i:i + 2], 16)) for i in (1, 3, 5))


def card(name, label, bg):
    panes = "".join(f'<div class="pane {b}"><img src="{name}" alt="{label}, {BGNAME[b]}"></div>' for b in bg)
    where = " e ".join(BGNAME[b] for b in bg)
    return (f'<figure>{panes}<figcaption><b>{label}</b><span>{where}</span>'
            f'<a href="{name}" download>{name}</a></figcaption></figure>')


def section(key, title, text):
    items = KIT[key]
    if key in ("orizzontale", "verticale", "scritta"):
        rows = [("Su fondo chiaro", [i for i in items if i[2] == "l"]), ("Su fondo scuro", [i for i in items if i[2] == "d"])]
        body = "".join(f'<h3>{t}</h3><div class="grid {key}">{"".join(card(n, l, b) for n, l, b, _ in r)}</div>' for t, r in rows)
    else:
        body = f'<div class="grid {key}">{"".join(card(n, l, b) for n, l, b, _ in items)}</div>'
    return f'<section id="{key}"><h2>{title}</h2><p class="lead">{text}</p>{body}</section>'


swatches = "".join(
    f'<li><div class="sw" style="background:{hx};color:{on}"><span>Aa</span></div>'
    f'<b>{n}</b><code>{hx}</code><code>RGB {rgb(hx)}</code><small>{use}</small></li>' for n, hx, use, on in PALETTE)
nav = "".join(f'<a href="#{k}">{t.split(" · ")[1]}</a>' for k, t, _ in SECTIONS)
sections = "".join(section(*s) for s in SECTIONS)

(OUT / "index.html").write_text(f"""<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tempo — linee guida del marchio</title>
<link rel="icon" href="tempo-favicon.svg" type="image/svg+xml">
<style>
  :root {{ --paper: #F6F4F1; --page: #FFFFFF; --rule: #E1DDD6; --ink: {INK}; --ink-2: #52525B; --pen: {ACCENT}; }}
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; font: 15px/1.55 system-ui, "Segoe UI", sans-serif; background: var(--paper); color: var(--ink); }}
  header {{ background: {DARK}; color: {CREAM}; padding: 48px 32px 40px; }}
  header .wrap {{ display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 24px; }}
  header img {{ height: 72px; }}
  header p {{ margin: 0; color: #A1A1AA; max-width: 46ch; }}
  nav {{ position: sticky; top: 0; z-index: 2; background: var(--paper); border-bottom: 1px solid var(--rule); }}
  nav .wrap {{ display: flex; flex-wrap: wrap; gap: 4px 20px; padding-top: 10px; padding-bottom: 10px; font-size: 14px; }}
  a {{ color: var(--pen); text-underline-offset: 3px; }}
  nav a {{ text-decoration: none; font-weight: 600; }} nav a:hover {{ text-decoration: underline; }}
  .wrap {{ max-width: 1200px; margin: 0 auto; padding-left: 32px; padding-right: 32px; }}
  main section {{ padding: 48px 0 8px; border-bottom: 1px solid var(--rule); scroll-margin-top: 64px; }}
  h1 {{ margin: 0; font-size: 15px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: {YELLOW}; }}
  h2 {{ margin: 0 0 6px; font-size: 24px; font-weight: 750; letter-spacing: -.01em; }}
  h3 {{ margin: 24px 0 10px; font-size: 13px; font-weight: 650; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }}
  .lead {{ margin: 0 0 20px; max-width: 70ch; color: var(--ink-2); }}
  .grid {{ display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); align-items: start; }}
  .grid.marchio {{ grid-template-columns: minmax(280px, 520px); }}
  figure {{ margin: 0; background: var(--page); border: 1px solid var(--rule); border-radius: 12px; overflow: hidden; }}
  .pane {{ height: 150px; display: flex; align-items: center; justify-content: center; padding: 24px; }}
  .pane.l {{ background: {CREAM}; }} .pane.d {{ background: {DARK}; }}
  .pane img {{ max-width: 100%; max-height: 84px; }}
  .marchio .pane, .icone .pane {{ height: 170px; }} .marchio .pane img {{ max-height: 112px; }}
  .verticale .pane {{ height: 200px; }} .verticale .pane img {{ max-height: 150px; }}
  figcaption {{ display: grid; gap: 2px; padding: 12px 14px; font-size: 14px; }}
  figcaption span {{ color: var(--ink-2); font-size: 13px; }}
  figcaption a {{ font: 12px ui-monospace, Consolas, monospace; overflow-wrap: anywhere; }}
  .palette {{ list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }}
  .palette li {{ display: grid; gap: 2px; font-size: 14px; }}
  .palette .sw {{ height: 96px; border-radius: 10px; border: 1px solid var(--rule); display: flex; align-items: flex-end; padding: 10px 12px; margin-bottom: 8px; }}
  .palette .sw span {{ font-size: 22px; font-weight: 750; }}
  .palette code {{ font: 12px ui-monospace, Consolas, monospace; color: var(--ink-2); }}
  .palette small {{ color: var(--ink-2); font-size: 13px; margin-top: 4px; }}
  .type {{ display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); }}
  .type > div {{ background: var(--page); border: 1px solid var(--rule); border-radius: 12px; padding: 20px 22px; }}
  .type img {{ height: 56px; margin: 6px 0 12px; }}
  .type .sample {{ font-size: 28px; font-weight: 700; letter-spacing: -.01em; margin: 6px 0 4px; }}
  .type ul, .rules ul {{ margin: 8px 0 0; padding-left: 18px; color: var(--ink-2); }}
  .rules {{ display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }}
  .rules > div {{ background: var(--page); border: 1px solid var(--rule); border-radius: 12px; padding: 20px 22px; }}
  .rules h3 {{ margin-top: 0; }}
  footer {{ padding: 32px 0 48px; color: var(--ink-2); font-size: 13px; }}
</style>
</head>
<body>
<header><div class="wrap">
  <div><h1>Linee guida del marchio</h1><img src="tempo-orizzontale-negativo.svg" alt="Tempo"></div>
  <p>Tempo è il monitor locale dei limiti d'uso di Claude Code. Il marchio è una giornata d'agenda: le ore di lavoro evidenziate e la penna sull'ora attuale.</p>
</div></header>
<nav aria-label="Sezioni"><div class="wrap">{nav}<a href="#palette">Palette</a><a href="#font">Font</a><a href="#uso">Regole d'uso</a></div></nav>
<main class="wrap">
{sections}
<section id="palette"><h2>7 · Palette</h2>
  <p class="lead">Cinque colori del marchio più inchiostro e notte per testo e fondo scuro. Il giallo e l'azzurro non portano mai testo piccolo; l'arancio Claude è l'accento del marchio e di tutta l'interfaccia.</p>
  <ul class="palette">{swatches}</ul>
</section>
<section id="font"><h2>8 · Font</h2>
  <p class="lead">La scritta del logo non è un font: è disegnata a tratti, quindi resta identica ovunque e non va mai riscritta a mano con un carattere.</p>
  <div class="type">
    <div><h3>Scritta del logo</h3><img src="tempo-scritta.svg" alt="tempo.">
      <ul><li>Lettere minuscole a tratto unico, spessore 7 su un'altezza di 33</li><li>Estremi e giunzioni arrotondati, come la penna del marchio</li><li>Punto finale sempre presente, nel colore d'accento</li></ul></div>
    <div><h3>Testi e interfaccia</h3><p class="sample">Font di sistema</p>
      <code>font-family: system-ui, "Segoe UI", sans-serif;</code>
      <ul><li>Segoe UI su Windows, SF Pro su macOS: nessun font da scaricare</li><li>Titoli 700, testo 400, etichette 600 in maiuscolo spaziato</li><li>Numeri tabulari (<code>font-variant-numeric: tabular-nums</code>)</li></ul></div>
  </div>
</section>
<section id="uso"><h2>9 · Regole d'uso</h2>
  <div class="rules">
    <div><h3>Area di rispetto</h3><ul><li>Attorno al logo, spazio libero pari almeno a metà del marchio (32 su 64)</li></ul></div>
    <div><h3>Dimensioni minime</h3><ul><li>Marchio e favicon: 16 px</li><li>Logo orizzontale: 96 px di larghezza</li><li>Solo scritta: 64 px di larghezza</li></ul></div>
    <div><h3>Fondi</h3><ul><li>Versioni normali su bianco caldo o bianco</li><li>Versioni “negativo” su notte o nero</li><li>Su foto o fondi colorati: monocromo</li></ul></div>
    <div><h3>Da non fare</h3><ul><li>Non deformare, ruotare o cambiare i colori</li><li>Non riscrivere “tempo.” con un font</li><li>Non mettere l'evidenziatore giallo con lettere chiare</li></ul></div>
  </div>
</section>
</main>
<footer class="wrap">Generato da <code>brand/genera.py</code>: per cambiare colori o proporzioni modifica lo script e rilancia <code>python genera.py .</code></footer>
</body>
</html>
""", encoding="utf-8")
for items in KIT.values():
    for name, *_ in items:
        print(name)
