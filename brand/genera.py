"""Genera tutta l'identità di Avanzo: kit, font dell'app e linee guida (index.html).

logo/<tipo>/  marchio, orizzontale, completo, verticale, scritta, mono
icone/        favicon, icona app, avatar
elementi/     livello, caricamento, motivo, onda, copertina
BRAND.md      la guida in testo, da passare a un prompt
font/         Baloo 2: variabile (sorgente), Bold ridotto (app), licenza
archivio/     proposte scartate, non generate

Uso: python brand/genera.py      (serve fonttools; l'app no, usa solo i file generati)
Font: Baloo 2, licenza OFL in font/OFL.txt. Nel kit le lettere sono tracciati.
"""
from pathlib import Path
from fontTools import subset
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

OUT = Path(__file__).parent
NAME, DESC = "Avanzo", "Claude usage monitor"
ORANGE, ORANGE_L, INK, SNOW = "#FF6A1F", "#E8590C", "#121214", "#F4F4F5"
NIGHT, SURFACE, RULE, ZINC, GREY = "#0F0F10", "#1A1A1B", "#2F2F31", "#A1A1A6", "#5A5A60"

# Dal font variabile al solo peso 700
font = instantiateVariableFont(TTFont(OUT / "font/Baloo2-wght.ttf"), {"wght": 700})
gs, cmap = font.getGlyphSet(), font.getBestCmap()

# Corpo: solo curve con tangente continua, una cresta e un'onda che cala
BODY = "M2 21C2 12.500 7 8 14.500 8C22.500 8 25.500 17 34.500 17C41.500 17 43.500 12.500 50 12.500C57 12.500 62 17 62 24V45A13 13 0 0 1 49 58H15A13 13 0 0 1 2 45Z"
BARS = [(x, 22.6 + 6.1 * n) for n, x in enumerate((13, 20, 27, 20, 13))]


def mark(c, cur, small=False):
    """Barre bucate nel corpo. small=True: ">" pieno, per 16-24 px. cur=None: monocromo, cursore bucato."""
    if small:
        cut = '<path d="M16 25.500L29 36.500L16 47.500" fill="none" stroke="#000" stroke-width="7.500" stroke-linecap="round" stroke-linejoin="round"/>'
        r = '<rect x="35" y="43.750" width="18" height="7.500" rx="3.750" fill="%s"/>'
    else:
        cut = "".join(f'<rect x="{x}" y="{y:.2f}" width="14" height="4.800" rx="2.400" fill="#000"/>' for x, y in BARS)
        r = f'<rect x="33" y="{BARS[-1][1]:.2f}" width="18" height="4.800" rx="2.400" fill="%s"/>'
    mid = f"m{c[1:]}{int(small)}{int(cur is None)}"
    return (f'<mask id="{mid}"><rect width="64" height="64" fill="#fff"/>{cut}{r % "#000"}</mask>'
            f'<path d="{BODY}" fill="{c}" mask="url(#{mid})"/>' + (r % cur if cur else ""))


def word(c, cur):
    """Unità del font, y verso l'alto; linea di base 0, altezza della x 494."""
    g, x = "", 0
    for ch in NAME:
        pen = SVGPathPen(gs, ntos=lambda v: f"{v:.1f}"); gs[cmap[ord(ch)]].draw(pen)
        g += f'<path transform="translate({x} 0)" d="{pen.getCommands()}" fill="{c}"/>'
        x += gs[cmap[ord(ch)]].width
    # punto arancio: poco più largo dell'asta (140), poggia dove poggiano le altre lettere
    g += f'<circle cx="{x + 81}" cy="74" r="81" fill="{cur}"/>'
    return g, x + 162


def svg(w, h, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.2f} {h}" role="img" aria-label="{NAME}">'
            f"<title>{NAME}</title>{body}</svg>\n")


S = .062


def wordsvg(c, cur):
    g, w = word(c, cur)
    return svg(w * S, 52, f'<g transform="translate(0 39) scale({S} -{S})">{g}</g>')


def horiz(c, cur, mcur, small=False):
    g, w = word(c, cur)
    # base del marchio (58) e linea di base della scritta coincidono
    return svg(76 + w * S * 1.25, 74, mark(c, mcur, small) + f'<g transform="translate(76 58) scale({S*1.25} -{S*1.25})">{g}</g>')


def full(c, cur, grey, desc):
    """Logo completo: descrittore largo quanto la scritta; l'icona va dalla cima della scritta alla base del descrittore."""
    k = S * 1.25
    g, w = word(c, cur)
    d, x = "", 0
    for ch in desc:
        pen = SVGPathPen(gs, ntos=lambda v: f"{v:.1f}"); gl = gs[cmap[ord(ch)]]; gl.draw(pen)
        d += f'<path transform="translate({x} 0)" d="{pen.getCommands()}" fill="{grey}"/>'
        x += gl.width
    kd = (w - 20) * k / x
    base = 47 + 10 + 606 * kd + 2           # linea di base del descrittore (quella della scritta è 47)
    m = base / 50                            # icona: alta 50 unità, da y=8 a y=58
    tx = 62 * m + 14
    return svg(tx + w * k, round(base + 220 * kd, 2),
               f'<g transform="translate({-2*m:.2f} {-8*m:.2f}) scale({m:.4f})">{mark(c, cur)}</g>'
               f'<g transform="translate({tx:.2f} 47) scale({k} -{k})">{g}</g>'
               f'<g transform="translate({tx + 20*k:.2f} {base:.2f}) scale({kd:.5f} -{kd:.5f})">{d}</g>')


def vert(c, cur):
    k = S * 1.25
    g, w = word(c, cur)
    W = w * k
    return svg(W, 168, f'<g transform="translate({W/2 - 64:.2f} -16) scale(2)">{mark(c, cur)}</g><g transform="translate(0 166) scale({k} -{k})">{g}</g>')


def tile(shape, k):
    return svg(64, 64, shape + f'<g transform="translate({32 - 32*k:.2f} {32 - 33*k:.2f}) scale({k})">{mark(SNOW, ORANGE)}</g>')


def cover():
    """Copertina 1280x640: l'onda del marchio come fondo, logo completo al centro."""
    g = full(SNOW, ORANGE, ZINC, DESC)
    inner = g[g.index("</title>") + 8:g.rindex("</svg>")]
    w, h = map(float, g.split('viewBox="0 0 ')[1].split('"')[0].split())
    k = 760 / w
    return svg(1280, 640, f'<rect width="1280" height="640" fill="{NIGHT}"/>'
               f'<path d="M0 470C150 400 270 400 400 450C560 512 700 560 860 530C1010 502 1120 490 1280 540V640H0Z" fill="{SURFACE}"/>'
               f'<path d="M0 560C170 500 300 510 430 550C600 602 740 620 900 600C1050 582 1150 580 1280 606V640H0Z" fill="{ORANGE}"/>'
               f'<g transform="translate(260 {270 - h*k/2:.1f}) scale({k:.4f})">{inner}</g>')


# Kit: categoria -> lista di (file, nome, fondi, svg); fondi: l chiaro, d scuro, o arancio
def pair(kind, fn):
    return [(f"avanzo-{kind}-su-chiaro.svg", "Su chiaro", "l", fn(INK, ORANGE_L, GREY)),
            (f"avanzo-{kind}-su-scuro.svg", "Su scuro", "d", fn(SNOW, ORANGE, ZINC))]


def mono(kind, fn):
    return [(f"avanzo-{kind}-mono-inchiostro.svg", f"{kind.capitalize()}, inchiostro", "o", fn(INK)),
            (f"avanzo-{kind}-mono-neve.svg", f"{kind.capitalize()}, neve", "d", fn(SNOW))]


# favicon arancio con prompt pieno: si vede su schede chiare e scure
FAVICON = svg(64, 64, f'<path d="{BODY}" fill="{ORANGE}"/><path d="M16 25.5L29 36.5L16 47.5" fill="none" stroke="{INK}" stroke-width="7.5" '
              f'stroke-linecap="round" stroke-linejoin="round"/><rect x="35" y="43.75" width="18" height="7.5" rx="3.75" fill="{INK}"/>')
KIT = {
    "marchio": pair("marchio", lambda c, o, g: svg(64, 64, mark(c, o))) + pair("marchio-piccolo", lambda c, o, g: svg(64, 64, mark(c, o, True))),
    "orizzontale": pair("orizzontale", lambda c, o, g: horiz(c, o, o)) + pair("orizzontale-piccolo", lambda c, o, g: horiz(c, o, o, True)),
    "completo": pair("completo", lambda c, o, g: full(c, o, g, DESC)),
    "verticale": pair("verticale", lambda c, o, g: vert(c, o)),
    "scritta": pair("scritta", lambda c, o, g: wordsvg(c, o)),
    "mono": mono("marchio", lambda c: svg(64, 64, mark(c, None))) + mono("orizzontale", lambda c: horiz(c, c, None)),
    "icone": [("avanzo-favicon.svg", "Favicon", "ld", FAVICON),
              ("avanzo-icona-app.svg", "Icona app (a vivo)", "ld", tile(f'<rect width="64" height="64" fill="{NIGHT}"/>', .7)),
              ("avanzo-avatar.svg", "Avatar rotondo", "ld", tile(f'<circle cx="32" cy="32" r="32" fill="{NIGHT}"/>', .62))],
    "grafica": [("avanzo-copertina.svg", "Copertina 1280×640", "d", cover())],
}


def level(r):
    """Marchio pieno per la frazione r: stesso disegno di livello() in src/shell.js."""
    y = 58 - 50 * r
    holes = "".join(f'<rect x="{x}" y="{by:.2f}" width="14" height="4.8" rx="2.4"/>' for x, by in BARS) + f'<rect x="33" y="{BARS[-1][1]:.2f}" width="18" height="4.8" rx="2.4"/>'
    return svg(64, 64, f'<mask id="m"><rect width="64" height="64" fill="#fff"/>{holes}</mask><clipPath id="c"><path d="M0 {y}C10 {y-4} 20 {y-4} 32 {y}S54 {y+4} 64 {y}V64H0Z"/></clipPath>'
               f'<g mask="url(#m)"><path d="{BODY}" fill="{RULE}"/><path d="{BODY}" fill="{SNOW}" clip-path="url(#c)"/></g>'
               f'<rect x="33" y="{BARS[-1][1]:.2f}" width="18" height="4.8" rx="2.4" fill="{ORANGE}"/>')


def loader():
    r = "".join(f'<rect x="{x}" y="{y:.2f}" width="{w}" height="4.8" rx="2.4" fill="{c}"><animate attributeName="opacity" values=".18;1;1;.18" keyTimes="0;.25;.6;1" dur="1.5s" begin="{i*.13:.2f}s" repeatCount="indefinite"/></rect>'
                for i, (x, y, w, c) in enumerate([(x, y, 14, SNOW) for x, y in BARS] + [(33, BARS[-1][1], 18, ORANGE)]))
    return svg(64, 64, f'<g transform="translate(0 -5)">{r}</g>')


def pattern():
    """Motivo 480x240: i prompt a barre sfalsati come mattoni, uno solo con il cursore acceso."""
    out = ""
    for r in range(4):
        for c in range(-1, 8):
            lit = (r, c) == (2, 4)
            bars = "".join(f'<rect x="{x}" y="{y:.1f}" width="14" height="4.8" rx="2.4"/>' for x, y in BARS)
            fill = f' fill="{ORANGE}"' if lit else ""
            out += f'<g transform="translate({c*64 + (32 if r % 2 else 0)} {r*60 - 8})" fill="{RULE}">{bars}<rect x="33" y="47" width="18" height="4.8" rx="2.4"{fill}/></g>'
    return svg(480, 240, f'<rect width="480" height="240" fill="{NIGHT}"/>{out}')


KIT["elementi"] = [(f"avanzo-livello-{n}.svg", f"Livello {n}%", "d", level(n / 100)) for n in (80, 45, 10)] + [
    ("avanzo-caricamento.svg", "Caricamento", "d", loader()),
    ("avanzo-motivo.svg", "Motivo", "d", pattern()),
    ("avanzo-onda.svg", "Onda", "d", svg(1280, 320, f'<path d="M0 150C150 80 270 80 400 130C560 192 700 240 860 210C1010 182 1120 170 1280 220V320H0Z" fill="{SURFACE}"/><path d="M0 240C170 180 300 190 430 230C600 282 740 300 900 280C1050 262 1150 260 1280 286V320H0Z" fill="{ORANGE}"/>'))]
# Ogni categoria nella sua cartella; da qui in poi il nome del file è il percorso da brand/
DIRS = {"icone": "icone", "grafica": "elementi", "elementi": "elementi"}  # tutte le altre: logo/<categoria>
KIT = {k: [(f"{DIRS.get(k, f'logo/{k}')}/{name}", *rest) for name, *rest in items] for k, items in KIT.items()}
for items in KIT.values():
    for name, _, _, data in items:
        (OUT / name).parent.mkdir(parents=True, exist_ok=True)
        (OUT / name).write_text(data, encoding="utf-8")

# Font dell'app: solo caratteri latini
sub = subset.Subsetter()
sub.populate(unicodes=[*range(0x20, 0x180), 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x20AC])
sub.subset(font)
font.recalcTimestamp = False  # stesso file a ogni rigenerazione: niente diff finti in git
font.save(OUT / "font/Baloo2-Bold.ttf")


def contrast(a, b):
    def lum(h):
        v = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        v = [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in v]
        return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + .05) / (y + .05)


for a, b in ((SNOW, NIGHT), (ZINC, NIGHT), (GREY, SNOW), (ORANGE, NIGHT), (INK, ORANGE)):
    assert contrast(a, b) >= 4.5, (a, b)

# BRAND.md è scritto a mano: se colori o forma cambiano qui, va aggiornato anche lì
BRAND = (OUT / "BRAND.md").read_text(encoding="utf-8")
for v in (NIGHT, SURFACE, RULE, GREY, ZINC, SNOW, INK, ORANGE, ORANGE_L, BODY, NAME, DESC):
    assert v in BRAND, f"BRAND.md non aggiornato: manca {v}"

# ---- Linee guida ----
PALETTE = [("Notte", NIGHT, "Fondo scuro, casa del marchio", SNOW), ("Superficie", SURFACE, "Pannelli", SNOW),
           ("Bordo", RULE, "Filetti su scuro", SNOW), ("Grafite", GREY, "Testo secondario su chiaro", SNOW),
           ("Zinco", ZINC, "Testo secondario su scuro", INK), ("Neve", SNOW, "Fondo chiaro, testo su scuro", INK),
           ("Inchiostro", INK, "Testo su chiaro", SNOW), ("Arancio", ORANGE, "Accento su scuro", INK),
           ("Arancio fondo", ORANGE_L, "Accento su chiaro: solo forme e testi grandi", INK)]


def figs(kind):
    out = ""
    for name, label, bgs, _ in KIT[kind]:
        panes = "".join(f'<div class="pane {b}"><img src="{name}" alt="{label}"></div>' for b in bgs)
        file = name.rsplit("/", 1)[-1]
        out += f'<figure>{panes}<figcaption><b>{label}</b><a href="{name}" download>{file}</a></figcaption></figure>'
    return f'<div class="grid">{out}</div>'


def box(title, *items):
    return f'<div class="box"><h3>{title}</h3><ul>{"".join(f"<li>{i}</li>" for i in items)}</ul></div>'


CONS = (f'<svg viewBox="-12 2 88 62" class="cons" role="img" aria-label="Costruzione del marchio"><path d="{BODY}" fill="{SNOW}"/>'
        + "".join(f'<rect x="{x}" y="{y:.2f}" width="14" height="4.8" rx="2.4" fill="{NIGHT}"/>' for x, y in BARS)
        + f'<rect x="33" y="{BARS[-1][1]:.2f}" width="18" height="4.8" rx="2.4" fill="{ORANGE}"/>'
        f'<path d="M-8 8H72M-8 58H72M2 4V62M62 4V62M13 18V62M51 18V62" stroke="{ORANGE}" stroke-width=".3" stroke-dasharray="1 1" fill="none"/></svg>')
PAL = "".join(f'<li><div style="background:{h};color:{on}">Aa <small>{contrast(h, on):.1f}:1</small></div><b>{n}</b><code>{h}</code><span>{use}</span></li>'
              for n, h, use, on in PALETTE)
SECTIONS = [
    ("idea", "Idea", "Un terminale che si consuma. Il bordo è un'onda che cala, il prompt <code>&gt;</code> è un grafico a barre, il cursore <code>_</code> è la barra accesa: quello che ti avanza.",
     f'<div class="two"><div class="box">{CONS}</div><div class="stack">'
     + box("Costruzione", "Corpo 60 × 50 su griglia 64", "Cinque barre da 14 × 4,8, passo 6,1, sfalsate di 7", "Cursore da 18 × 4,8 allineato all'ultima barra")
     + box("Nome", "Si scrive Avanzo, con l'iniziale maiuscola", "Il punto arancio sta nel logo, non nei testi", f"Descrittore: {DESC}") + "</div></div>"),
    ("marchio", "Marchio", "La versione piccola ha il prompt a tratto pieno: si usa sotto i 32 px.", figs("marchio")),
    ("orizzontale", "Logo orizzontale", "La versione da usare per prima: documenti, slide. Sotto i 45 px di altezza (header) si usa la piccola, con il prompt pieno.", figs("orizzontale")),
    ("completo", "Logo completo", "Con il descrittore, dove Avanzo si presenta per la prima volta.", figs("completo")),
    ("verticale", "Logo verticale", "Per spazi quadrati o stretti.", figs("verticale")),
    ("scritta", "Solo scritta", "Quando il marchio è già visibile lì vicino.", figs("scritta")),
    ("mono", "Monocromo", "Un solo colore: timbri, stampa, fondo arancio.", figs("mono")),
    ("icone", "Icone", "Favicon, icona app, avatar.", figs("icone")),
    ("palette", "Palette", "Neutri freddi e un solo accento: l'arancio segna la cosa accesa. I colori di stato (in linea, attenzione, sforamento) restano quelli dell'interfaccia.",
     f'<ul class="pal">{PAL}</ul>'),
    ("font", "Tipografia", "Baloo 2 presenta, il font di sistema spiega, il monospace conta.",
     '<div class="three"><div class="box"><h3>Titoli</h3><p class="disp">Quanto ti avanza</p><code>Baloo 2, 700</code></div>'
     '<div class="box"><h3>Testi</h3><p class="txt">Al ritmo di oggi arrivi al reset con circa l\'88%.</p><code>system-ui, "Segoe UI"</code></div>'
     '<div class="box"><h3>Numeri e codice</h3><p class="mon">42% · 1.204.332</p><code>ui-monospace, Consolas</code></div></div>'),
    ("grafica", "Onda e barre", "Due elementi grafici, entrambi presi dal marchio: l'onda che cala per i fondi, le barre arrotondate per i dati.", figs("grafica")),
    ("elementi", "Elementi", "Forme del marchio al lavoro nell'app: il livello si svuota con il consumo, le barre del prompt segnalano il caricamento, l'onda chiude la pagina.", figs("elementi")),
    ("voce", "Voce", "Diretta, in italiano, senza rimproveri. Prima la risposta, poi i numeri.",
     '<div class="two">' + box("Così", "Ti avanza il 46% fino a giovedì.", "In recupero: al ritmo di oggi ci stai.", "Nessun dato da 2 ore: il mod non sta inviando.")
     + box("Non così", "Attenzione! Stai consumando troppo!", "Utilizzo risorse: 54,00%", "Ops, qualcosa è andato storto") + "</div>"),
    ("uso", "Regole d'uso", "", '<div class="three">'
     + box("Spazio", "Margine libero: metà dell'altezza del marchio", "Marchio: minimo 32 px (piccolo: 16)", "Orizzontale: minimo 45 px di altezza (piccolo: 24)", "Completo: minimo 240 px di larghezza")
     + box("Fondi", "Scuro: notte, superficie", "Chiaro: neve, bianco", "Arancio: solo monocromo inchiostro")
     + box("Da non fare", "Deformare, ruotare, aggiungere ombre", "Cambiare colore a barre, cursore o punto", "Riscrivere il nome con un altro font") + "</div>"),
]
NAV = "".join(f'<a href="#{i}">{t}</a>' for i, t, _, _ in SECTIONS)
MAIN = "".join(f'<section id="{i}"><h2>{t}</h2><p class="lead">{p}</p>{b}</section>' for i, t, p, b in SECTIONS)
CSS = """
@font-face{font-family:"Baloo 2";src:url(font/Baloo2-Bold.ttf);font-weight:700}
*{box-sizing:border-box}html{scroll-padding-top:70px}body{margin:0;background:@NIGHT;color:@SNOW;font:15px/1.55 system-ui,"Segoe UI",sans-serif}
header img{display:block;width:100%;height:auto}h1{position:absolute;clip-path:inset(50%)}
nav{position:sticky;top:0;z-index:2;background:@NIGHT;border-bottom:1px solid @RULE;padding:12px 32px;display:flex;flex-wrap:wrap;justify-content:center;gap:4px 20px}
a{color:@ORANGE}nav a{color:@SNOW;text-decoration:none}nav a:hover{color:@ORANGE}
main{max-width:1160px;margin:auto;padding:0 32px 64px}section{padding-top:64px}h2,h3{font-family:"Baloo 2",sans-serif;margin:0;line-height:1.2}h2{font-size:36px}h3{font-size:18px}
.lead{margin:4px 0 22px;color:@ZINC;max-width:68ch}.grid,.three{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
.two{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}.stack{display:grid;gap:16px}
#marchio .grid,#orizzontale .grid,#mono .grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}
figure{margin:0;border:1px solid @RULE;border-radius:14px;overflow:hidden}.pane{height:190px;padding:32px}.pane img{display:block;width:100%;height:100%;object-fit:contain}
.l{background:@SNOW}.d{background:@NIGHT}.o{background:@ORANGE}#grafica .pane{height:auto;padding:0}#grafica img{height:auto}
figcaption{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 12px;padding:10px 16px;background:@SURFACE;font-size:13px}
.box{background:@SURFACE;border-radius:14px;padding:22px 24px}.box ul{margin:8px 0 0;padding-left:18px;color:@ZINC}.box p{margin:8px 0}.cons{display:block;width:100%;max-height:320px}
code{font:12px ui-monospace,Consolas,monospace;color:@ZINC}.pal{list-style:none;margin:0;padding:0;display:grid;gap:20px 16px;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
.pal li{display:grid;font-size:14px;align-content:start}.pal div{height:100px;border:1px solid @RULE;border-radius:14px;padding:12px;font:700 22px "Baloo 2";margin-bottom:8px}
.pal small{font:12px system-ui}.pal span{color:@ZINC;font-size:13px}.disp{font:700 36px/1.1 "Baloo 2"}.txt{font-size:20px}.mon{font:24px ui-monospace,Consolas,monospace}
"""
for k in ("SURFACE", "NIGHT", "ORANGE", "SNOW", "RULE", "ZINC"):
    CSS = CSS.replace("@" + k, globals()[k])
(OUT / "index.html").write_text(
    '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    f'<title>Avanzo, linee guida del marchio</title><link rel="icon" href="icone/avanzo-favicon.svg" type="image/svg+xml"><style>{CSS}</style></head>'
    f'<body><header><h1>Avanzo, linee guida del marchio</h1><img src="elementi/avanzo-copertina.svg" alt="Avanzo. Claude usage monitor"></header>'
    f'<nav aria-label="Sezioni">{NAV}</nav><main>{MAIN}</main></body></html>\n', encoding="utf-8")
print(sum(map(len, KIT.values())), "svg, font", (OUT / "font/Baloo2-Bold.ttf").stat().st_size // 1024, "KB")
