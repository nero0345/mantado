# Mantado-Marke

Logo, Farben und daraus erzeugte Icons. Welche Farbe wofür steht, steht in `docs/DESIGN.md`.

## Inhalt

| Datei | Was |
| --- | --- |
| `original/` | Auszug aus dem Brand-Paket vom 22.11.2026 (Logo hell, weiß, einfarbig, Symbol, Social Card, Farbpalette, `mantado_colors.css/json`, App-Icon 1024). Nur Rastergrafiken. |
| `mantado-symbol.svg` | Manta als Vektor, blauer Körper, pastellblauer Flügel. Für helle Hintergründe. |
| `mantado-symbol-white.svg` | Dasselbe mit weißem Körper, für blaue oder dunkle Hintergründe. |
| `mantado-app-icon.svg`, `-1024.png` | App-Icon: abgerundetes blaues Quadrat mit weißem Manta. |
| `mantado-wordmark.png` | Schriftzug „Mantado“ aus dem Paket, am linken Rand um einen Rest der Flügelspitze gekürzt. |
| `mantado-wordmark.svg`, `-white.svg`, `-ink.svg` | Schriftzug als Vektor in Markenblau, Weiß und Ink, nachgezeichnet aus dem einfarbigen Logo (`tools/trace-wordmark.py`). Für Druck, Store-Grafiken und alles, was größer als etwa 500 px wird. |
| `social-preview.png` | Vorschaubild für GitHub (1280 × 640), erscheint, wenn jemand den Link zum Repository teilt. Wird unter Settings › General › Social preview hochgeladen; per API geht das nicht. |
| `tools/` | Masken, nachgezeichnete Pfade und Skripte, mit denen die Dateien oben und die App-Icons entstanden sind. `tools/make-cards.mjs` erzeugt das Vorschaubild und die gerahmten Bilder `docs/screenshots/<Sprache>-hero.png` aus den Screenshots, `tools/gen-lucide-kotlin.mjs` die Projektsymbole für Android und die Uhr (D-171), `tools/trace-wordmark.py` den Schriftzug als SVG. |

Farben: Primär `#35628A`, Akzent `#A9CDE3`, Ink `#243342`, Hintergrund `#F4F8FB`. Für den Dunkelmodus kommt Tiefsee `#13202C` dazu, die übrigen dunklen Töne stehen in `docs/DESIGN.md`.

## Wie das Symbol entstanden ist

Das Brand-Paket enthält nur PNGs. Das Symbol wurde aus `original/app_icon_1024.png` nachgezeichnet:

1. Zwei Masken auf 2048 px: die Silhouette (alles Helle, der Haken bleibt als Aussparung) und der pastellblaue Flügel. Beide geglättet, der Flügel leicht vergrößert und auf die Silhouette beschnitten, damit sein Außenrand genau auf dem des Körpers liegt (`tools/mask-*.png`).
2. Nachgezeichnet mit [potrace](https://www.npmjs.com/package/potrace) (`tools/trace.js`, Ergebnis `tools/paths.json`).
3. `tools/gen_brand.py` skaliert die Pfade und schreibt die SVGs hier, `apps/web/public/icon*.{svg,png}`, die Linux-Icons, die Android- und Wear-Drawables (Launcher, Themed Icon, Benachrichtigung) und die Pfade für `apps/web/src/components/Logo.tsx`. PNGs rendert es mit ImageMagick.

Aufruf (Pillow, ImageMagick und Node nötig; der erste Pfad ist ein Arbeitsordner mit `tracer/paths.json` und `tracer/sil.png`):

```bash
python3 docs/brand/tools/gen_brand.py /pfad/zum/arbeitsordner "$PWD"
```

Das Nachzeichnen ist eine Annäherung. Kleine Unterschiede zum Original gibt es an den Flügelspitzen und an der Kante zwischen Körper und Flügel. Für Druck oder eine Markenanmeldung sollte das Logo von Hand als Vektor gesetzt werden; dann reicht es, `tools/paths.json` zu ersetzen und das Skript neu laufen zu lassen.

## Wie der Schriftzug entstanden ist

Auch der Schriftzug liegt im Paket nur als PNG vor, höchstens etwa 560 px breit. Er ist keine Schrift, die man nachsetzen könnte: Nunito, die Überschriftenschrift der App, hat ein anderes „M“, ein zweistöckiges „a“ und weitere Abstände. `tools/trace-wordmark.py` nimmt deshalb den Alphakanal von `original/mantado_logo_mono_blue.png`, trennt die Buchstaben, glättet jeden einzeln achtfach vergrößert (die Transparenz hat nur 23 Stufen, ungeglättet werden die Rundungen eckig) und zeichnet ihn mit potrace nach. Das Ergebnis deckt sich zu 98 % mit dem Original; die Abweichungen liegen an den abgerundeten Ecken.

```bash
python3 -m venv /tmp/venv && /tmp/venv/bin/pip install potracer pillow numpy
/tmp/venv/bin/python docs/brand/tools/trace-wordmark.py
```
