# Mantado – Designkonzept

Kurzfassung für alle Clients (Web/PWA, Linux über Tauri, Android, Wear OS). Die Web-Werte stehen als CSS-Variablen in `apps/web/src/styles/tokens.css`. Android übernimmt dieselben Farben als Material-3-Farbschema.

## Leitidee

Ruhig, klar, schnell. Mantado ist ein Werkzeug für den Alltag, kein Projektmanagement. Deshalb:

- **Wenig Chrom, viel Inhalt.** Aufgaben stehen im Vordergrund, Bedienelemente erscheinen dort, wo sie gebraucht werden.
- **Ein Tipp für das Häufigste.** Abhaken, Erfassen und Öffnen gehen sofort. Alles andere liegt im Detail.
- **Farbe hat Bedeutung.** Rot heißt überfällig oder hohe Priorität, Mantado-Blau heißt Aktion oder Auswahl. Topic-Farben sind nur kleine Punkte.
- **Offline ist normal.** Der Sync-Status ist sichtbar, aber unaufdringlich. Es gibt keine blockierenden Ladezustände.
- Oberfläche auf Deutsch, Ansprache mit „du“.

## Farben

| Token | Hell | Dunkel | Verwendung |
| --- | --- | --- | --- |
| `--bg` | `#F4F8FB` | `#13202C` | Seitenhintergrund (hell: „Soft Background“ aus dem Brand-Paket, dunkel: Tiefsee) |
| `--surface` | `#FFFFFF` | `#1B2B3A` | Karten, Listen, Dialoge |
| `--surface-2` | `#EAF0F5` | `#22364A` | Hover, Eingabefelder, Seitenleiste |
| `--border` | `#E2EAF1` | `#263A4C` | Trennlinien, Rahmen |
| `--text` | `#243342` | `#E8F0F6` | Haupttext (hell: „Ink“) |
| `--text-muted` | `#5B6B7A` | `#9DB0C2` | Metadaten, Beschriftungen |
| `--text-subtle` | `#7A8896` | `#8197AB` | Platzhalter, erledigte Aufgaben |
| `--primary` | `#35628A` | `#A9CDE3` | Hauptaktion, Auswahl, Fokus (Mantado-Blau, dunkel das Pastellblau) |
| `--primary-strong` | `#284C6C` | `#C6DEEC` | Hover/aktiv |
| `--primary-soft` | `#E3EEF6` | `#22384D` | Chips, ausgewählte Flächen |
| `--on-primary` | `#FFFFFF` | `#13202C` | Text auf Primärfläche |
| `--accent` / `--on-accent` | `#A9CDE3` / `#243342` | `#A9CDE3` / `#13202C` | Pastellblau, nur als Fläche, nie als Text auf Hell |
| `--nav-active` / `--on-nav-active` | `#A9CDE3` / `#243342` | `#22384D` / `#E8F0F6` | aktiver Navigationspunkt |
| `--logo-body` / `--logo-wing` | `#35628A` / `#A9CDE3` | `#FFFFFF` / `#A9CDE3` | Farben des Manta im Logo |
| `--danger` | `#C2412D` | `#F08A7A` | überfällig, löschen, Priorität hoch |
| `--danger-soft` | `#F8E1DC` | `#3A2528` | Hintergrund für Warnungen |
| `--warning` | `#B7791F` | `#E0A650` | Priorität mittel, offline |
| `--success` | `#2F8A4E` | `#6CC48A` | synchronisiert, erledigt |
| `--info` | `#3B7DBF` | `#7FB0E6` | Priorität niedrig, „delegiert“ |

Die Farben kommen aus dem Brand-Paket (`docs/brand/`): Primär `#35628A`, Akzent `#A9CDE3`, Ink `#243342`, Hintergrund `#F4F8FB`. Hell entspricht dem Entwurf „D · Hell & ruhig“, dunkel dem Entwurf „E · Tiefsee“ (D-094).

**Topic-Farben** (Auswahl beim Anlegen, unverändert, weil Topics ohne eigene Farbe ihre Farbe aus dieser Liste ableiten): `#22706A` Petrol, `#3B7DBF` Blau, `#7A5BC7` Violett, `#C2417A` Beere, `#C2412D` Rot, `#D08A1E` Senf, `#6B8E23` Oliv, `#6B7280` Grau.

Kontrast: Text auf Fläche erfüllt WCAG AA (mindestens 4,5:1). Information wird nie nur über Farbe vermittelt. Priorität trägt immer auch ein Symbol, überfällig auch ein Datum.

Dunkelmodus folgt der Systemeinstellung (`prefers-color-scheme`), lässt sich aber pro Gerät in den Einstellungen unter „Darstellung“ festlegen (D-114). Zur Wahl stehen Hell und Dunkel sowie acht weitere Schemata (D-118): hell Salbei, Sand, Lavendel und Rosé, dunkel Mitternacht, Wald, Aubergine und Graphit. Die Farben aller Schemata stehen in `packages/shared/themes/themes.json`, die Tabellen oben zeigen Hell und Dunkel. Im Web setzt `lib/theme.ts` sie als CSS-Variablen an `<html>` und `data-theme` auf hell oder dunkel; die Android-App baut daraus ihr Material-Farbschema. Wer ein Schema ergänzt, braucht alle Farbrollen, einen deutschen Namen mit englischer Übersetzung und muss den Kontrasttest in `packages/shared/src/themes.test.ts` bestehen.

## Schrift

- **Inter Variable**, selbst gehostet über `@fontsource-variable/inter`, also ohne externe Anfragen. Rückfall: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. Auf Android Roboto bzw. die Systemschrift.
- **Nunito Variable** (`--font-display`, selbst gehostet über `@fontsource-variable/nunito`) für Seitentitel und den Schriftzug neben dem Logo, Gewicht 800 bzw. 900. Sie ist rund wie der Schriftzug im Logo. Die Android-App bleibt bei der Systemschrift.
- Ziffern tabellarisch (`font-variant-numeric: tabular-nums`) für Uhrzeiten und Zähler.

| Stufe | Größe / Zeilenhöhe | Gewicht | Verwendung |
| --- | --- | --- | --- |
| `--font-xs` | 12 / 16 px | 500 | Chips, Zähler |
| `--font-sm` | 14 / 20 px | 400 | Metadaten, Beschriftungen |
| `--font-md` | 16 / 24 px | 400 | Aufgabentitel, Fließtext (Mindestgröße für Eingaben, verhindert Zoom auf iOS) |
| `--font-lg` | 18 / 26 px | 600 | Abschnittsüberschriften („Heute“) |
| `--font-xl` | 22 / 28 px | 600 | Seitentitel |
| `--font-2xl` | 28 / 34 px | 600 | Login, leere Zustände |

## Abstände, Raster, Formen

- Basis **4 px**. Skala: `--space-1` 4, `--space-2` 8, `--space-3` 12, `--space-4` 16, `--space-5` 24, `--space-6` 32, `--space-7` 48.
- Radien: `--radius-sm` 8 px (Eingaben, Buttons), `--radius-md` 10 px (Dialoge, Kanban-Karten), `--radius-card` 14 px (Karten, Kalender, Kanban-Spalten), `--radius-full` für Chips und Avatare.
- Schatten nur für schwebende Elemente (Dialog, Schnell-Erfassung): `--shadow-float`.
- Touch-Ziele mindestens **44 × 44 px**, die Checkbox hat eine sichtbare Größe von 22 px bei 44 px Trefferfläche.
- Breakpoints: Handy < 720 px (Bottom-Navigation, Heute/Morgen untereinander), Tablet 720–1099 px (Seitenleiste eingeklappt), Desktop ≥ 1100 px (Seitenleiste 260 px, Heute/Morgen nebeneinander, Detail als Seitenpanel 420 px).
- Inhaltsbreite maximal 1200 px.

## Bewegung

150 ms `ease-out` für Hover, Abhaken und Panels. Beim Abhaken füllt sich der Kreis, der Titel wird durchgestrichen und die Aufgabe rutscht nach unten. `prefers-reduced-motion` schaltet die Animationen ab.

## Komponenten

| Komponente | Beschreibung |
| --- | --- |
| **AppShell** | Seitenleiste (Desktop) bzw. Bottom-Navigation (Handy) mit Start, Aufgaben (Zähler der Inbox, D-100), Kalender, Projekte (im Code `topics`, D-099), Einstellungen, dazu der Sync-Status. |
| **TaskRow** | Runde Checkbox, Titel (umbrochen, D-096) und eine Metazeile mit Chips: Uhrzeit, Datum (rot wenn überfällig), Topic-Punkt mit Name, Labels, Unteraufgaben `2/5`, Priorität (Flagge, Farbe nach Stufe), Zahl der Kommentare (Sprechblase, D-123), Avatar des Zuständigen bzw. Badge „delegiert an X“ / „von X“. Antippen öffnet das Detail, die Checkbox hakt ab. |
| **DaySection** | Überschrift („Heute“, „Morgen“, „Überfällig“), Datum klein daneben, Anzahl offener Aufgaben. Leerer Zustand mit kurzem Satz. |
| **QuickAdd** | Schwebt als Karte am unteren Rand (D-189): Eingabefeld „Neue Aufgabe …“, Ziel-Chips (Heute / Morgen / Nächste Woche / Ohne Datum) und auf Start und unter „Aufgaben“ (Inbox, Alle) ein Chip für das Projekt (D-098). Am Handy eingeklappt, bis man tippt (D-096); beim Tippen schließt ein „×“ die Erfassung. Mit gewähltem Projekt in dessen Farbe getönt (D-102). Enter legt an, das Feld bleibt fokussiert für die nächste Aufgabe. |
| **TaskDetail** | Seitenpanel (Desktop) bzw. Vollbild-Sheet (Handy). Titel, Status (Segmente Offen / In Arbeit / Erledigt), Datum, Uhrzeit, Dauer, Ort, Priorität, Topic, Zuständig, Labels, Beschreibung, Unteraufgaben als Checkliste mit Eingabezeile, Anhänge, Kommentare (Avatar, Name, Zeit, darunter der Text; eigene mit Bearbeiten und Löschen, Eingabefeld unten), Meta (Ersteller, erledigt am, Verschiebe-Zähler). Felder ohne Recht sind sichtbar, aber gesperrt, mit Hinweis „Nur {Ersteller} kann das ändern“. |
| **ShoppingList** | Projekt im Einkaufsmodus (D-124): Eingabezeile „Was fehlt?“, große Zeilen mit großem Kreis, ein Tipp auf die ganze Zeile hakt ab. Erledigte stehen durchgestrichen und gedämpft unter „Erledigt n“ mit „Erledigte entfernen“. Rechts ein Pfeil zu den Details. Im Web steht vor dem Namen ein Einkaufswagen statt des Farbpunkts, die Werkzeugleiste entfällt. |
| **Button** | `primary` (Mantado-Blau gefüllt), `secondary` (Rahmen), `ghost` (nur Text/Icon), `danger`. Höhe 40 px, Icon-Buttons 44 × 44 px. |
| **Input / Select / Textarea** | Fläche `--surface-2`, 1 px Rahmen, Fokus-Ring 2 px `--primary`. Beschriftung immer sichtbar (kein reiner Platzhalter). |
| **Chip** | 24 px hoch, Radius voll, Fläche `--surface-2` oder Topic-/Label-Farbe mit 15 % Deckkraft. |
| **Avatar** | Kreis mit Initialen, Farbe stabil aus der Nutzer-ID abgeleitet (Topic-Palette). |
| **SyncIndicator** | Punkt plus Text: grün „Synchronisiert“, blau pulsierend „Gleiche ab …“, Senf „Offline · 3 Änderungen warten“, rot „Fehler: …“. |
| **Dialog / Sheet** | Abgedunkelter Hintergrund, Escape und Tipp daneben schließen, Fokus bleibt im Dialog. |
| **EmptyState** | Kurzer Satz und gegebenenfalls eine Aktion, keine Illustrationen. |
| **Toast** | Unten mittig, 4 s, für abgelehnte Änderungen („Änderung nicht erlaubt: nur Anna kann den Titel ändern“). |

## Android-App

Die Android-App folgt seit D-106 dem Entwurf „B“. Die fünf Hauptreiter haben oben einen Kopf in Mantado-Blau, der unter die Statusleiste reicht und unten in einer ungleichmäßigen Welle ausläuft, angelehnt an den Flügel im Logo. Unter der Kante läuft eine pastellblaue Linie, die von links einblendet. Im Kopf stehen nur Titel und bei „Heute“ das Datum; Zähler oder einen Fortschritt zeigt er absichtlich nicht, weil das Druck aufbaut. Im Dunkelmodus ist der Kopf ein tiefes Blau (`#22384D`). Unterseiten (Projekt, Aufgabe, Einstellungsseiten) haben nur einen schmalen blauen Streifen unter der Statusleiste, der in einer sehr flachen Welle über dem Titel endet (D-107). Darunter steht die Leiste mit Zurück-Pfeil auf dem normalen Hintergrund. Projektliste, Einstellungen, Profil, Labels, Geräte und Nutzer stehen abschnittsweise auf denselben Karten wie die Aufgaben. Aufgabenzeilen liegen abschnittsweise auf Karten (weiß, 14 dp Radius, Haarlinie zwischen den Zeilen) und haben links einen 4 dp breiten Streifen in der Projektfarbe, ohne Projekt in `outlineVariant`. Abgehakt wird wie im Web mit einem runden Kreis, rot umrandet bei Priorität 3, blau gefüllt mit Haken, wenn erledigt.

Seit D-116 sieht der Web-Client (und damit die Linux-App) genauso aus. `components/PageHeader.tsx` zeichnet den Wellenkopf (`WaveHeader`) für Start, Aufgaben, Kalender, Projekte und Einstellungen und die flache Welle (`FlatWaveBand`) für die Projektseite und, nur am Handy, für die Aufgabendetails. Die Welle ist dieselbe Kurve wie in `Brand.kt`, als SVG in einem 1000 × 100 großen Feld, das sich auf die Breite streckt; die Linie behält dabei ihre 2 px. Am Handy ist die Welle 34 px hoch, ab 720 px Breite 46 px, damit sie auf breiten Bildschirmen nicht flach wird. Die Farben stehen als `--header-bg`, `--header-title`, `--header-subtitle` und `--header-line` in `tokens.css`, die Browserleiste hat dieselbe Farbe wie der Kopf. Der Kopf scrollt im Web mit, statt stehen zu bleiben, damit am Handy mehr Platz für die Liste bleibt. Aufgabenzeilen haben den Streifen in der Projektfarbe, Karten und Abschnitte einen Radius von 14 px (`--radius-card`). Der Seitentitel bleibt in Nunito, die Android-App nutzt weiter die Systemschrift.

Das Widget „Heute“ (D-122) übernimmt Hintergrund, Kopf und Akzent aus dem gewählten Farbschema, mit denselben runden Kreisen wie die App. Im Kopf stehen zwei runde Knöpfe, Mikrofon (D-128) und Plus. Die Kachel und die Verknüpfungen (D-121) haben eigene einfarbige Symbole (`ic_tile_add`, `ic_shortcut_add`, `ic_shortcut_mic`, `ic_shortcut_today`), weil das System sie selbst einfärbt.

## Der Manta (Easter Egg)

Neben dem Logo gibt es einen zweiten, versteckten Manta (D-117), bewusst anders gezeichnet: von oben, naturnah, mit eingerollten Kopflappen und langem Schwanz. Er bewegt sich immer ruhig, mit langsamem Flügelschlag und weich an- und auslaufenden Bahnen, nie ruckartig. Form und die elf Farbvarianten stehen in `packages/shared/manta/manta.json`; wer eine Variante ändert, ändert sie für Web und App zugleich. Neue Varianten brauchen einen deutschen Namen, der im Katalog `mantado.en.json` übersetzt ist, und für den dunklen Kopf eine Zuordnung dunklerer Farben (`dark`).

## Symbole

[Lucide](https://lucide.dev) (Linienstärke 2, 18–20 px), auf Android die Material Symbols in der Variante „Rounded“. Feste Zuordnung: Start `sun`, Aufgaben `list-todo`, Projekt `folder` (D-099), geteilt `users`, Einstellungen `settings`, Priorität `flag`, Uhrzeit `clock`, Ort `map-pin`, delegiert `user-round-check`, offline `cloud-off`.

## Wear OS (Ausblick)

Schwarzer Hintergrund, Karten in Blaugrau (`#1A2632`) und Pastellblau `#A9CDE3` als Akzent. Eine Liste „Heute“ mit runden Kreisen links wie auf dem Handy (D-190) und eine Diktat-Taste als Hauptaktion. Die Kachel zeigt die Anzahl offener Aufgaben und die nächsten drei Titel.

## Logo und Icons

Das Logo ist ein Manta von oben, der Haken sitzt im Körper, der rechte Flügel ist pastellblau. Quelle ist das Brand-Paket in `docs/brand/original/`; das Symbol ist daraus als Vektor nachgezeichnet (`docs/brand/mantado-symbol.svg`). Alle App-Icons entstehen aus diesem Symbol, nicht aus den PNGs mit eingebackenen runden Ecken, weil Android, Wear OS und die PWA die Form selbst ausschneiden. Wie die Dateien erzeugt werden, steht in `docs/brand/README.md`.

| Ort | Datei | Form |
| --- | --- | --- |
| Web, Favicon | `apps/web/public/icon.svg` | blaues abgerundetes Quadrat, weißer Manta |
| PWA | `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` | maskable und Apple-Icon randlos, Manta im sicheren Bereich |
| Seitenleiste, Login | `components/Logo.tsx` | Manta inline, Farben über `--logo-body`/`--logo-wing` |
| Android | `res/drawable/ic_launcher_*.xml` | Adaptive Icon: Hintergrund `#35628A`, Vordergrund Manta, `monochrome` für Themed Icons |
| Wear OS | `wear/res/drawable/ic_launcher_*.xml` | Hintergrund `#13202C` (Tiefsee) |
| Benachrichtigungen | `ic_notification.xml` (App und Uhr) | weiße Manta-Silhouette |
| Linux | `apps/desktop/src-tauri/icons/*.png` | wie Web |
