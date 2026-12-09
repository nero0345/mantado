"""Puts symbol and wordmark together as the full logo (docs/brand/mantado-logo*.svg).

Both parts already exist as vectors: the manta from gen_brand.py, the lettering from
trace-wordmark.py. Size and position follow original/mantado_logo_transparent.png (917 x 324 px):
there the manta is 342 px wide at the left edge (matched at 98 %), the lettering starts at
x = 351 and y = 100, measured from the manta's top left corner. Only the standard library is needed.

    python3 docs/brand/tools/make-logo.py
"""
import re
from pathlib import Path

BRAND = Path(__file__).resolve().parents[1]
SYMBOL_WIDTH = 342
TEXT_AT = (351, 100)

BLUE, WING, WHITE, BLACK = '#35628A', '#A9CDE3', '#FFFFFF', '#000000'
# name suffix: (body, wing, lettering), the same set as in the brand package.
VARIANTS = {
    '': (BLUE, WING, BLUE),
    '-white': (WHITE, WING, WHITE),
    '-mono-blue': (BLUE, BLUE, BLUE),
    '-mono-black': (BLACK, BLACK, BLACK),
}

symbol = (BRAND / 'mantado-symbol.svg').read_text()
vw, vh = (float(v) for v in re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', symbol).groups())
body, wing = re.findall(r' d="([^"]+)"', symbol)
word = (BRAND / 'mantado-wordmark.svg').read_text()
ww, wh = (float(v) for v in re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', word).groups())
letters = re.search(r' d="([^"]+)"', word).group(1)

scale = SYMBOL_WIDTH / vw
width = TEXT_AT[0] + ww
height = max(vh * scale, TEXT_AT[1] + wh)


def num(v: float) -> str:
    return f'{v:.2f}'.rstrip('0').rstrip('.')


for suffix, (c_body, c_wing, c_text) in VARIANTS.items():
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {num(width)} {num(height)}" role="img" aria-label="Mantado">\n'
        f'  <g transform="scale({num(scale)})">\n'
        f'    <path fill="{c_body}" d="{body}"/>\n'
        f'    <path fill="{c_wing}" d="{wing}"/>\n'
        f'  </g>\n'
        f'  <path transform="translate({TEXT_AT[0]} {TEXT_AT[1]})" fill="{c_text}" fill-rule="evenodd" d="{letters}"/>\n'
        f'</svg>\n'
    )
    (BRAND / f'mantado-logo{suffix}.svg').write_text(svg)
print(f'{len(VARIANTS)} logos, {num(width)} x {num(height)}')
