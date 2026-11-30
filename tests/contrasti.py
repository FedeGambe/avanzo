"""Contrasti WCAG dei token di src/style.css, in entrambi i temi: python tests/contrasti.py"""
import re
from pathlib import Path

CSS = (Path(__file__).parent.parent / "src/style.css").read_text(encoding="utf-8")
TOK = {k: v for k, *v in re.findall(r"--([\w-]+): light-dark\((#\w{6}), (#\w{6})\)", CSS)}


def rgb(h):
    return [int(h[i:i + 2], 16) for i in (1, 3, 5)]


def lum(c):
    v = [x / 255 for x in c]
    v = [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in v]
    return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]


def contrasto(a, b):
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + .05) / (y + .05)


TESTO = [(f, b) for f in ("ink", "ink-2", "pen-ink", "ok", "warn", "bad") for b in ("paper", "page")]
TESTO += [("ink", "rule-soft"), ("ink", "rule"), ("ink-2", "rule-soft"), ("on-pen", "pen")]
FORME = [(f, b) for f in ("pen", "pencil", "cursor") for b in ("paper", "page")]
FORME += [(f, "page") for f in TOK if re.match(r"[ct]-", f)]

errori = []
for i, tema in enumerate(("chiaro", "scuro")):
    c = {k: rgb(v[i]) for k, v in TOK.items()}
    prove = [(f, b, contrasto(c[f], c[b]), 4.5) for f, b in TESTO] + [(f, b, contrasto(c[f], c[b]), 3) for f, b in FORME]
    for s in ("ok", "warn", "bad"):  # pillola del verdetto: testo sulla sua tinta all'8% (.pill in style.css)
        prove.append((s, "tinta", contrasto(c[s], [.08 * a + .92 * b for a, b in zip(c[s], c["page"])]), 4.5))
    errori += [f"{tema}: {f} su {b} {r:.2f} < {m}" for f, b, r, m in prove if r < m]
print("\n".join(errori) or "contrasti ok")
raise SystemExit(bool(errori))
