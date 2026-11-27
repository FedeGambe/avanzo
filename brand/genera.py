"""Genera il kit logo di Tempo in <progetto>/brand/. Uso: python genera.py <cartella brand>"""
import sys
from pathlib import Path

OUT = Path(sys.argv[1]); OUT.mkdir(exist_ok=True)
INK, CREAM, GREEN, YELLOW, LIME = "#1F2B22", "#FFF7D6", "#2F6B3E", "#F6E85A", "#CFE84A"
DARK = "#0F1A13"

# Scritta "tempo." disegnata a tratti con estremi tondi. Leve: R = raggio delle pance (altezza delle lettere),
# SW = spessore del tratto, GAP = spazio tra le lettere, E_DEG = dove finisce la e (più alto = bocca più aperta).
R, SW, GAP, E_DEG, ARCH = 13, 7, 6, 50, 8
h = SW / 2
CY = 10 + h + R                 # centro delle pance; x-height da CY-R a CY+R (centri del tratto)
TOP, BASE = CY - R, CY + R


def f(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def build():
    import math
    x = 9                                              # t
    t = f"M{x} 4V{f(BASE - 7.5)}Q{x} {f(BASE)} {x + 7.5} {f(BASE)}H{x + 9}M{x - 5} {f(TOP)}H{x + 9}"
    right = x + 9 + h
    cx = right + GAP + h + R                           # e: barra poco sopra il centro, terminale tondo a E_DEG
    by = CY - 1.5; dx = math.sqrt(R * R - 1.5 * 1.5); a = math.radians(E_DEG)
    e = f"M{f(cx - dx)} {f(by)}H{f(cx + dx)}A{R} {R} 0 1 0 {f(cx + R * math.cos(a))} {f(CY + R * math.sin(a))}"
    right = cx + R + h
    m0 = right + GAP + h                               # m: due archi
    ay = TOP + ARCH
    m = (f"M{f(m0)} {f(BASE)}V{f(ay)}A{ARCH} {ARCH} 0 0 1 {f(m0 + 2 * ARCH)} {f(ay)}V{f(BASE)}"
         f"M{f(m0 + 2 * ARCH)} {f(ay)}A{ARCH} {ARCH} 0 0 1 {f(m0 + 4 * ARCH)} {f(ay)}V{f(BASE)}")
    right = m0 + 4 * ARCH + h
    p0 = right + GAP + h                               # p: asta con discendente + pancia
    p = f"M{f(p0)} {f(TOP)}V{f(BASE + R)}M{f(p0)} {f(CY)}A{R} {R} 0 1 1 {f(p0 + 2 * R)} {f(CY)}A{R} {R} 0 1 1 {f(p0)} {f(CY)}"
    right = p0 + 2 * R + h
    ox = right + GAP + h                               # o
    o = f"M{f(ox)} {f(CY)}A{R} {R} 0 1 1 {f(ox + 2 * R)} {f(CY)}A{R} {R} 0 1 1 {f(ox)} {f(CY)}"
    right = ox + 2 * R + h
    dot = (right + 4 + 4.5, BASE + h - 4.5)            # punto appoggiato sulla linea di base
    hl_w = m0 + 4 * ARCH + h + 2                       # evidenziatore sotto "tem"
    return " ".join([t, e, m, p, o]), dot, hl_w, math.ceil(dot[0] + 5), math.ceil(BASE + R + h + 1)


LETTERS, DOT, HL_W, WORD_W, WORD_H = build()


def word(ink, dot, x=0, y=0, s=1.0, hl=None):
    g = f'<g transform="translate({x} {y}) scale({s})">'
    if hl:
        g += (f'<rect x="-2" y="{f(CY - 3)}" width="{f(HL_W)}" height="{f(R + h + 5)}" rx="2" fill="{hl}" '
              f'transform="rotate(-1.5 {f(HL_W / 2)} {f(CY + 6)})"/>')
    g += (f'<path d="{LETTERS}" fill="none" stroke="{ink}" stroke-width="{SW}" stroke-linecap="round" stroke-linejoin="round"/>'
          f'<circle cx="{f(DOT[0])}" cy="{f(DOT[1])}" r="4.5" fill="{dot}"/></g>')
    return g


def mark(x=0, y=0, s=1.0, sq=GREEN, b1=YELLOW, b2=LIME, pen=CREAM, dot=True, rx=14, bleed=False, thick=False):
    sw = 7 if thick else 5
    g = f'<g transform="translate({x} {y}) scale({s})">'
    g += f'<rect x="0" y="0" width="64" height="64" fill="{sq}"/>' if bleed else f'<rect x="2" y="2" width="60" height="60" rx="{rx}" fill="{sq}"/>'
    if thick:
        g += f'<rect x="10" y="13" width="44" height="14" fill="{b1}"/><rect x="10" y="37" width="44" height="14" fill="{b2}"/>'
        g += f'<path d="M40 7v50" stroke="{pen}" stroke-width="{sw}"/>'
    else:
        g += f'<rect x="12" y="15" width="40" height="12" rx="2" fill="{b1}"/><rect x="12" y="37" width="40" height="12" rx="2" fill="{b2}"/>'
        g += f'<path d="M38 10v44" stroke="{pen}" stroke-width="{sw}" stroke-linecap="round"/>'
        if dot:
            g += f'<circle cx="38" cy="32" r="5" fill="{pen}"/>'
    return g + "</g>"


def mono_mark(color, x=0, y=0, s=1.0):
    # Un solo colore: fasce e penna ritagliate dal quadrato (trasparenti)
    mid = "m" + color.strip("#")
    return (f'<g transform="translate({x} {y}) scale({s})"><mask id="{mid}"><rect width="64" height="64" fill="#fff"/>'
            '<rect x="12" y="15" width="40" height="12" rx="2" fill="#000"/><rect x="12" y="37" width="40" height="12" rx="2" fill="#000"/>'
            '<path d="M38 10v44" stroke="#fff" stroke-width="9" stroke-linecap="round"/>'
            '<path d="M38 10v44" stroke="#000" stroke-width="5" stroke-linecap="round"/><circle cx="38" cy="32" r="5" fill="#000"/></mask>'
            f'<rect x="2" y="2" width="60" height="60" rx="14" fill="{color}" mask="url(#{mid})"/></g>')


def svg(w, h, body, title, bg=None):
    b = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="{title}">'
            f"<title>{title}</title>{b}{body}</svg>\n")


S = 1.0  # scala della scritta accanto al marchio da 64
TY = round(32 - CY * S, 2)                   # centro delle lettere allineato al centro del marchio
LW, LH = 80 + round(WORD_W * S), max(64, round(TY + WORD_H * S))
VW, VX = WORD_W, round((WORD_W - 64) / 2)    # verticale: marchio centrato sopra la scritta
VH = 88 + WORD_H
files = {
    # Marchio
    "tempo-marchio.svg": svg(64, 64, mark(), "Tempo"),
    "tempo-marchio-mono-scuro.svg": svg(64, 64, mono_mark(INK), "Tempo"),
    "tempo-marchio-mono-chiaro.svg": svg(64, 64, mono_mark(CREAM), "Tempo"),
    # Orizzontale: marchio + scritta
    "tempo-orizzontale.svg": svg(LW, LH, mark() + word(INK, GREEN, 80, TY, S), "Tempo"),
    "tempo-orizzontale-negativo.svg": svg(LW, LH, mark() + word(CREAM, YELLOW, 80, TY, S), "Tempo"),
    "tempo-orizzontale-mono-scuro.svg": svg(LW, LH, mono_mark(INK) + word(INK, INK, 80, TY, S), "Tempo"),
    "tempo-orizzontale-mono-chiaro.svg": svg(LW, LH, mono_mark(CREAM) + word(CREAM, CREAM, 80, TY, S), "Tempo"),
    # Verticale: marchio sopra, scritta sotto
    "tempo-verticale.svg": svg(VW, VH, mark(VX, 0) + word(INK, GREEN, 0, 88), "Tempo"),
    "tempo-verticale-negativo.svg": svg(VW, VH, mark(VX, 0) + word(CREAM, YELLOW, 0, 88), "Tempo"),
    # Solo scritta (versione A con evidenziatore, e semplice)
    "tempo-scritta.svg": svg(WORD_W, WORD_H, word(INK, GREEN, hl=YELLOW), "Tempo"),
    "tempo-scritta-semplice.svg": svg(WORD_W, WORD_H, word(INK, GREEN), "Tempo"),
    "tempo-scritta-negativo.svg": svg(WORD_W, WORD_H, word(CREAM, YELLOW, hl="#2F6B3E"), "Tempo"),
    "tempo-scritta-mono-scuro.svg": svg(WORD_W, WORD_H, word(INK, INK), "Tempo"),
    # Piccole dimensioni e icone
    "tempo-favicon-16.svg": svg(64, 64, mark(rx=12, thick=True), "Tempo"),
    "tempo-icona-app.svg": svg(64, 64, mark(bleed=True), "Tempo"),
    "tempo-avatar.svg": svg(64, 64, '<circle cx="32" cy="32" r="32" fill="#2F6B3E"/>' + mark(10, 10, 44 / 64, sq="none"), "Tempo"),
}
for name, data in files.items():
    (OUT / name).write_text(data, encoding="utf-8")

# Foglio di prova: tutte le versioni su chiaro e su scuro
def bgs(n):  # su quali fondi va usata ogni versione
    if "negativo" in n or "chiaro" in n: return "d"
    if "scritta" in n or "orizzontale" in n or "verticale" in n or "mono-scuro" in n: return "l"
    return "ld"
cells = "".join(
    '<figure>' + "".join(f'<div class="bg {b}"><img src="{n}" alt=""></div>' for b in bgs(n)) + f'<figcaption>{n}</figcaption></figure>'
    for n in files)
(OUT / "index.html").write_text(f"""<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Tempo — kit logo</title>
<style>body{{margin:0;padding:32px;font:14px system-ui;background:#FFFDF5;color:{INK}}}h1{{margin:0 0 24px}}
main{{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:20px;align-items:start}}figure{{margin:0;border:1px solid #E6DDB5;border-radius:10px;overflow:hidden;background:#fff}}
.bg{{height:120px;display:flex;align-items:center;justify-content:center}}.l{{background:{CREAM}}}.d{{background:{DARK}}}
img{{max-height:72px;max-width:80%}}figcaption{{padding:8px 12px;font-family:ui-monospace,Consolas,monospace;font-size:12px}}</style></head>
<body><h1>Tempo — kit logo</h1><main>{cells}</main></body></html>
""", encoding="utf-8")
print("\n".join(files))
