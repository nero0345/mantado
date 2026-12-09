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
| `mantado-logo.svg`, `-white.svg`, `-mono-blue.svg`, `-mono-black.svg` | Ganzes Logo, Manta links und Schriftzug, als Vektor: farbig, für blaue oder dunkle Hintergründe, einfarbig blau und einfarbig schwarz wie im Paket. `tools/make-logo.py` setzt es aus `mantado-symbol.svg` und `mantado-wordmark.svg` in den Maßen von `original/mantado_logo_transparent.png` zusammen (98 % Deckung). |
| `social-preview.png` | Vorschaubild für GitHub (1280 × 640), erscheint, wenn jemand den Link zum Repository teilt. Wird unter Settings › General › Social preview hochgeladen; per API geht das nicht. |
| `play/feature-graphic-en.png`, `-de.png` | Feature-Grafik für Google Play (1024 × 500, ohne Transparenz, wie Play sie verlangt): weißes Logo, Slogan und zwei Handy-Screenshots. Erzeugt von `tools/make-cards.mjs`; Logo und Text halten Abstand zum Rand, weil Play die Grafik manchmal auf die Mitte zuschneidet. |
| `tools/` | Masken, nachgezeichnete Pfade und Skripte, mit denen die Dateien oben und die App-Icons entstanden sind. `tools/make-cards.mjs` erzeugt das Vorschaubild, die Feature-Grafik für Google Play und die gerahmten Bilder `docs/screenshots/<Sprache>-hero.png` aus den Screenshots, `tools/gen-lucide-kotlin.mjs` die Projektsymbole für Android und die Uhr (D-171), `tools/trace-wordmark.py` den Schriftzug als SVG, `tools/make-logo.py` das ganze Logo, `tools/trace-symbol.py` die Pfade des Mantas. |

Farben: Primär `#35628A`, Akzent `#A9CDE3`, Ink `#243342`, Hintergrund `#F4F8FB`. Für den Dunkelmodus kommt Tiefsee `#13202C` dazu, die übrigen dunklen Töne stehen in `docs/DESIGN.md`.

## Wie das Symbol entstanden ist

Das Brand-Paket enthält nur PNGs. Das Symbol wurde aus `original/app_icon_1024.png` nachgezeichnet:

1. Zwei Masken auf 2048 px: die Silhouette (alles Helle, der Haken bleibt als Aussparung) und der pastellblaue Flügel. Beide geglättet, der Flügel leicht vergrößert und auf die Silhouette beschnitten, damit sein Außenrand genau auf dem des Körpers liegt (`tools/mask-*.png`).
2. `tools/trace-symbol.py` glättet beide Masken (Gaußscher Weichzeichner mit σ 13 px, an der dünnen Schwanzspitze weich auslaufend auf σ 6 px) und zeichnet sie mit potrace nach (Ergebnis `tools/paths.json`). Ohne das Glätten übernahm potrace die kleinen Unebenheiten der Masken, und der Umriss sah groß gezeigt wellig aus (D-173).
3. `tools/gen_brand.py` skaliert die Pfade und schreibt die SVGs hier, `apps/web/public/icon*.{svg,png}`, die Linux-Icons und die Android- und Wear-Drawables (Launcher, Themed Icon, Benachrichtigung). PNGs rendert es mit ImageMagick. Die Pfade für `apps/web/src/components/Logo.tsx` legt es als `logo_paths.json` in den Arbeitsordner; sie werden von Hand eingesetzt.
4. `tools/make-logo.py` setzt danach das ganze Logo neu zusammen, `tools/make-cards.mjs` das Vorschaubild.

Aufruf (potracer, Pillow, numpy, ImageMagick und Node nötig):

```bash
python3 -m venv /tmp/venv && /tmp/venv/bin/pip install potracer pillow numpy
/tmp/venv/bin/python docs/brand/tools/trace-symbol.py /tmp/brand-work
python3 docs/brand/tools/gen_brand.py /tmp/brand-work "$PWD"
python3 docs/brand/tools/make-logo.py
```

Das Nachzeichnen ist eine Annäherung. Kleine Unterschiede zum Original gibt es an den Flügelspitzen, die durch das Glätten etwas runder sind, und an der Kante zwischen Körper und Flügel. Für Druck oder eine Markenanmeldung sollte das Logo von Hand als Vektor gesetzt werden; dann reicht es, `tools/paths.json` zu ersetzen und das Skript neu laufen zu lassen.

## Wie der Schriftzug entstanden ist

Auch der Schriftzug liegt im Paket nur als PNG vor, höchstens etwa 560 px breit. Er ist keine Schrift, die man nachsetzen könnte: Nunito, die Überschriftenschrift der App, hat ein anderes „M“, ein zweistöckiges „a“ und weitere Abstände. `tools/trace-wordmark.py` nimmt deshalb den Alphakanal von `original/mantado_logo_mono_blue.png`, trennt die Buchstaben, glättet jeden einzeln achtfach vergrößert (die Transparenz hat nur 23 Stufen, ungeglättet werden die Rundungen eckig) und zeichnet ihn mit potrace nach. Das Ergebnis deckt sich zu 98 % mit dem Original; die Abweichungen liegen an den abgerundeten Ecken.

```bash
python3 -m venv /tmp/venv && /tmp/venv/bin/pip install potracer pillow numpy
/tmp/venv/bin/python docs/brand/tools/trace-wordmark.py
```
