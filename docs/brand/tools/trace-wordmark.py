"""Traces the wordmark "Mantado" from the brand package into SVG (docs/brand/mantado-wordmark*.svg).

The package has the wordmark only as PNG, and its letters are not a font one could use instead
(Nunito, the display font of the app, has a different M and a two-storey a). So the alpha channel of
the single-colour logo is cropped to the lettering, enlarged eight times, smoothed and traced with
potrace; the curves are scaled back to the size of the original.

    python3 -m venv /tmp/venv && /tmp/venv/bin/pip install potracer pillow numpy
    /tmp/venv/bin/python docs/brand/tools/trace-wordmark.py
"""
from pathlib import Path

import numpy as np
import potrace
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'docs/brand/original/mantado_logo_mono_blue.png'
OUT = ROOT / 'docs/brand'
SCALE = 8
# Blur in pixels of the original: its alpha has only 23 levels, and without this the curves come
# out as polygons. More would round off the corners of M and t.
BLUR = 2.2
COLORS = {'': '#35628A', '-white': '#FFFFFF', '-ink': '#243342'}

alpha = Image.open(SOURCE).convert('RGBA').getchannel('A')
# The lettering starts right of the manta, after the widest run of empty columns between them.
cols = np.asarray(alpha).max(axis=0) > 0
best, run, start = 0, 0, 0
for x in range(250, alpha.width):
    run = 0 if cols[x] else run + 1
    if run > best:
        best, start = run, x + 1
box = alpha.crop((start, 0, alpha.width, alpha.height))
left, top, right, bottom = box.getbbox()
pad = 4
box = box.crop((left - pad, top - pad, right + pad, bottom + pad))



def letters(mask: np.ndarray) -> list[np.ndarray]:
    """Connected areas of ink (4-neighbourhood); each letter is one, holes included."""
    seen = np.zeros_like(mask, dtype=bool)
    out = []
    for y0, x0 in zip(*np.nonzero(mask)):
        if seen[y0, x0]:
            continue
        stack, area = [(y0, x0)], np.zeros_like(mask, dtype=bool)
        seen[y0, x0] = True
        while stack:
            y, x = stack.pop()
            area[y, x] = True
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < mask.shape[0] and 0 <= nx < mask.shape[1] and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    stack.append((ny, nx))
        if area.sum() > 30:
            out.append(area)
    return out


# Each letter is smoothed on its own: the letters stand so close that one blur would join them.
src = np.asarray(box, dtype=np.float32)
plist = []
for area in letters(src > 64):
    grown = Image.fromarray((area * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
    one = Image.fromarray((src * (np.asarray(grown) > 0)).astype(np.uint8))
    big = one.resize((one.width * SCALE, one.height * SCALE), Image.LANCZOS).filter(ImageFilter.GaussianBlur(SCALE * BLUR))
    # potracer fills the False pixels, so the letter is False.
    plist += list(potrace.Bitmap(np.asarray(big) < 128).trace(turdsize=SCALE * SCALE * 6, alphamax=1.0, opticurve=True, opttolerance=0.2))


def pt(p) -> str:
    return f'{p.x / SCALE - pad:.2f} {p.y / SCALE - pad:.2f}'


parts = []
for curve in plist:
    d = [f'M{pt(curve.start_point)}']
    for seg in curve.segments:
        if seg.is_corner:
            d.append(f'L{pt(seg.c)}L{pt(seg.end_point)}')
        else:
            d.append(f'C{pt(seg.c1)} {pt(seg.c2)} {pt(seg.end_point)}')
    parts.append(''.join(d) + 'Z')
path = ''.join(parts)

w, h = box.width - 2 * pad, box.height - 2 * pad
for suffix, color in COLORS.items():
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="Mantado">'
        f'<path fill="{color}" fill-rule="evenodd" d="{path}"/></svg>\n'
    )
    (OUT / f'mantado-wordmark{suffix}.svg').write_text(svg)
print(f'{len(plist)} shapes, {w}x{h}, {len(path)} characters of path data')
