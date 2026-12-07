"""Generate Mantado brand files (SVG, PNG, Android vectors) from the traced symbol paths."""
import json, re, subprocess, sys
from pathlib import Path
from PIL import Image

S = Path(sys.argv[1])          # scratchpad
R = Path(sys.argv[2])          # repo root
T = S / 'tracer'

paths = json.load(open(T / 'paths.json'))
mask = Image.eval(Image.open(T / 'sil.png'), lambda v: 255 - v)
x0, y0, x1, y1 = mask.getbbox()
BW, BH = x1 - x0, y1 - y0
VW = 100.0
VH = round(VW * BH / BW, 2)

BLUE, ACCENT, INK, WHITE, DEEP = '#35628A', '#A9CDE3', '#243342', '#FFFFFF', '#13202C'


def transform(d, scale, dx, dy, prec=2):
    """Affine-transform an absolute M/L/C path (potrace output)."""
    tokens = re.findall(r'[MLCZz]|-?\d*\.?\d+', d)
    out, coord = [], []
    for t in tokens:
        if t in 'MLCZz':
            out.append(t)
            continue
        coord.append(float(t))
        if len(coord) == 2:
            x = (coord[0] - x0) * scale + dx
            y = (coord[1] - y0) * scale + dy
            out.append(f'{num(x, prec)},{num(y, prec)}')
            coord = []
    return ' '.join(out)


def num(v, prec):
    s = f'{v:.{prec}f}'
    if '.' in s:
        s = s.rstrip('0').rstrip('.')
    return '0' if s == '-0' else s


def fit(width, cx, cy, prec=2):
    scale = width / BW
    h = BH * scale
    dx, dy = cx - width / 2, cy - h / 2
    return transform(paths['sil'], scale, dx, dy, prec), transform(paths['wing'], scale, dx, dy, prec)


sil, wing = fit(VW, VW / 2, VH / 2)

brand = R / 'docs' / 'brand'
brand.mkdir(parents=True, exist_ok=True)
for name, body in [('mantado-symbol.svg', BLUE), ('mantado-symbol-white.svg', WHITE)]:
    (brand / name).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {VW:g} {VH:g}">\n'
        f'  <path fill="{body}" d="{sil}"/>\n  <path fill="{ACCENT}" d="{wing}"/>\n</svg>\n')


def icon_svg(size, rx, width_frac, bg=BLUE, body=WHITE):
    s, w = fit(size * width_frac, size / 2, size / 2 + size * 0.01, 1)
    rect = f'<rect width="{size}" height="{size}" rx="{rx}" fill="{bg}"/>' if rx is not None else f'<rect width="{size}" height="{size}" fill="{bg}"/>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}">\n  {rect}\n'
            f'  <path fill="{body}" d="{s}"/>\n  <path fill="{ACCENT}" d="{w}"/>\n</svg>\n')


def render(svg_text, out, px):
    tmp = S / 'tmp_icon.svg'
    tmp.write_text(svg_text)
    big = S / 'tmp_icon.png'
    subprocess.run(['convert', '-background', 'none', '-density', str(int(96 * 2048 / 512)), str(tmp), str(big)], check=True)
    Image.open(big).convert('RGBA').resize((px, px), Image.LANCZOS).save(out, optimize=True)


web = R / 'apps' / 'web' / 'public'
rounded = icon_svg(512, 112, 0.66)
(web / 'icon.svg').write_text(rounded)
render(rounded, web / 'icon-192.png', 192)
render(rounded, web / 'icon-512.png', 512)
render(icon_svg(512, None, 0.54), web / 'icon-maskable-512.png', 512)
render(icon_svg(512, None, 0.64), web / 'apple-touch-icon.png', 180)
(brand / 'mantado-app-icon.svg').write_text(rounded)
render(rounded, brand / 'mantado-app-icon-1024.png', 1024)

tauri = R / 'apps' / 'desktop' / 'src-tauri' / 'icons'
for name, px in [('32x32.png', 32), ('128x128.png', 128), ('128x128@2x.png', 256), ('icon.png', 512)]:
    render(rounded, tauri / name, px)

# Android adaptive icons: 108 viewport, symbol about 58 wide (inside the 66 safe circle).
fs, fw = fit(58, 54, 55, 2)
fg = ('<?xml version="1.0" encoding="utf-8"?>\n<!-- Mantado manta, traced from docs/brand. Generated, see docs/brand/README.md. -->\n'
      '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
      '    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">\n'
      f'    <path android:fillColor="#FFFFFFFF" android:pathData="{fs}" />\n'
      f'    <path android:fillColor="#FFA9CDE3" android:pathData="{fw}" />\n</vector>\n')
mono = ('<?xml version="1.0" encoding="utf-8"?>\n<!-- Single-colour manta for Android 13 themed icons. Generated. -->\n'
        '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
        '    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">\n'
        f'    <path android:fillColor="#FFFFFFFF" android:pathData="{fs}" />\n</vector>\n')
ns, _ = fit(22, 12, 12.3, 2)
notif = ('<?xml version="1.0" encoding="utf-8"?>\n<!-- Manta silhouette, white for the status bar. Generated. -->\n'
         '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
         '    android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">\n'
         f'    <path android:fillColor="#FFFFFFFF" android:pathData="{ns}" />\n</vector>\n')
adaptive = ('<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            '    <background android:drawable="@drawable/ic_launcher_background" />\n'
            '    <foreground android:drawable="@drawable/ic_launcher_foreground" />\n'
            '    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />\n</adaptive-icon>\n')
for mod, bg in [('app', BLUE), ('wear', DEEP)]:
    d = R / 'apps' / 'android' / mod / 'src' / 'main' / 'res' / 'drawable'
    (d / 'ic_launcher_foreground.xml').write_text(fg)
    (d / 'ic_launcher_monochrome.xml').write_text(mono)
    (d / 'ic_notification.xml').write_text(notif)
    (d / 'ic_launcher.xml').write_text(adaptive)
    (d / 'ic_launcher_background.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n'
        f'    <solid android:color="{bg}" />\n</shape>\n')

# Web logo component paths (viewBox 0 0 100 VH, one decimal).
ls, lw = fit(VW, VW / 2, VH / 2, 1)
(S / 'logo_paths.json').write_text(json.dumps({'vh': VH, 'sil': ls, 'wing': lw}))
print('viewBox', VW, VH, 'sil chars', len(ls), 'wing chars', len(lw))
