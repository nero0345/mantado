"""Traces the manta from the two masks into tools/paths.json, the input of gen_brand.py.

The masks (2048 px, black shape on white) were made from the app icon of the brand package and
carry its small unevenness along the edges; traced as they are, the outline looks wavy when the
logo is shown large. So each mask is blurred first (SIGMA px) and cut at half, which keeps the
shape and its corners but evens out the edge, then traced with potrace. The smoothed silhouette is
also written as sil.png, which gen_brand.py measures.

    python3 -m venv /tmp/venv && /tmp/venv/bin/pip install potracer pillow numpy
    /tmp/venv/bin/python docs/brand/tools/trace-symbol.py /tmp/brand-work
    python3 docs/brand/tools/gen_brand.py /tmp/brand-work "$PWD"
"""
import json
import sys
from pathlib import Path

import numpy as np
import potrace
from PIL import Image, ImageFilter

TOOLS = Path(__file__).resolve().parent
WORK = Path(sys.argv[1]) / 'tracer'
WORK.mkdir(parents=True, exist_ok=True)
TIP_SIGMA, TIP_FROM, TIP_TO = 6, 160, 40  # px above the lowest point of the tail
SIGMA = 13  # 7 still left steps along the check; 13 keeps the thin line between body and wing.


def smooth(name: str, keep_tip: bool = False) -> Image.Image:
    shape = Image.eval(Image.open(TOOLS / name).convert('L'), lambda v: 255 - v)  # shape white
    soft = np.asarray(shape.filter(ImageFilter.GaussianBlur(SIGMA)), dtype=np.float32)
    if keep_tip:
        # The thin curled end of the tail would come out short and blunt; near the bottom the blur
        # fades to TIP_SIGMA, over a ramp so no step shows where they meet.
        bottom = shape.getbbox()[3]
        fine = np.asarray(shape.filter(ImageFilter.GaussianBlur(TIP_SIGMA)), dtype=np.float32)
        rows = np.arange(soft.shape[0], dtype=np.float32)[:, None]
        w = np.clip((rows - (bottom - TIP_FROM)) / (TIP_FROM - TIP_TO), 0, 1)
        soft = w * fine + (1 - w) * soft
    return Image.fromarray(((soft >= 128) * 255).astype(np.uint8))


def trace(shape: Image.Image) -> str:
    # potracer fills the False pixels, so the shape is False.
    curves = potrace.Bitmap(np.asarray(shape) < 128).trace(turdsize=200, alphamax=1.0, opticurve=True, opttolerance=0.2)
    p = lambda q: f'{q.x:.3f} {q.y:.3f}'
    d = []
    for c in curves:
        d.append(f'M {p(c.start_point)}')
        for s in c.segments:
            d.append(f'L {p(s.c)} L {p(s.end_point)}' if s.is_corner else f'C {p(s.c1)}, {p(s.c2)}, {p(s.end_point)}')
        d.append('Z')
    return ' '.join(d)


sil = smooth('mask-silhouette.png', keep_tip=True)
wing = smooth('mask-wing.png')
Image.eval(sil, lambda v: 255 - v).save(WORK / 'sil.png')
paths = {'sil': trace(sil), 'wing': trace(wing)}
(WORK / 'paths.json').write_text(json.dumps(paths))
(TOOLS / 'paths.json').write_text(json.dumps(paths))
print({k: len(v) for k, v in paths.items()})
