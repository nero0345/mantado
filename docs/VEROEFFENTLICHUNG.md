# Offene Punkte nach der Veröffentlichung

Mantado ist seit dem 08.12.2026 öffentlich (Repository, Image, apt-Paketquelle, Releases ab 0.9.6). Hier steht nur noch, was offen ist. Erledigtes steht in der Git-Historie dieser Datei und in den Entscheidungen (D-133, D-141, D-142, D-151). Den Test auf echten Geräten führt [GERAETETEST.md](GERAETETEST.md). Stand 09.12.2026.

## Bald

- [ ] **Automatisches APK-Update des Servers prüfen:** Nach dem Update auf das neueste Image sollte im Server-Log `android app updated from GitHub` stehen, und die Web-Einstellungen bieten die Android-App in der neuesten Version an.
- [ ] **Anleitungen von außen prüfen:** in einem privaten Browserfenster den Schnellstart aus der README ausführen und den Stack in Portainer ohne Token aus dem Repository anlegen.
- [ ] **Vorschaubild hochladen:** `docs/brand/social-preview.png` unter Settings › General › Social preview. Dann zeigen geteilte Links zum Repository das Bild statt des GitHub-Standards.
- [ ] **Werbeclip in die READMEs:** Die Clips aus `docs/promo/` (D-138) im Editor auf github.com in die README ziehen; GitHub lädt sie hoch und zeigt sie als Video. Von der Kommandozeile geht das nicht.
- [ ] **Android-Entwicklerverifizierung:** Google verlangt ab 2027 weltweit, dass Apps auch außerhalb von Play von einem verifizierten Entwickler stammen; ohne Verifizierung bleibt nur adb oder ein eigener Ablauf mit Wartezeit. Ein kostenloses Konto für Hobbyentwickler reicht für bis zu 20 Geräte, für die freie Verteilung braucht es ein verifiziertes Konto (25 US-Dollar). Vor dem Jahreswechsel den Stand prüfen und das Konto anlegen. Stand 08.12.2026: gilt seit dem 30.09.2026 in Brasilien, Indonesien, Singapur und Thailand.

## Später

- [ ] **arm64-Image auf einem echten Raspberry Pi starten.** Gebaut wird es seit D-151 und vor dem Hochladen unter Emulation gestartet.
- [ ] **Demo-Instanz** mit Beispieldaten, die sich jede Nacht zurücksetzt.
- [ ] **F-Droid.** Braucht reproduzierbare Builds; die Play-Dienste der Uhr-Verbindung gelten dort als unfrei, die App bräuchte also eine Variante ohne Uhr.
- [ ] **Google Play,** derzeit nicht geplant. Einmalig 25 US-Dollar für das Entwicklerkonto; neue private Konten müssen die App vor der Freigabe 14 Tage lang mit mindestens 12 Testern in einem geschlossenen Test laufen lassen. Uhr und Handy könnten dann über Play aktualisieren. Die Feature-Grafik liegt bereit: `docs/brand/play/feature-graphic-de.png` und `-en.png`.

## Dauerhaft wichtig

Den Android-Signierschlüssel (`*.jks`, Passwort nicht im Repository) und den Ordner `~/.mantado-apt-gnupg` mit dem Schlüssel der apt-Paketquelle (ID `70A7046F47BD0B67`) sicher aufbewahren. Ohne den Android-Schlüssel lassen sich installierte Apps nicht mehr aktualisieren, ohne den apt-Schlüssel müssten alle Linux-Nutzer der Paketquelle neu vertrauen. Beide liegen zusätzlich als Secrets im Repository (`ANDROID_…`, `APT_SIGNING_KEY`), lassen sich dort aber nicht wieder auslesen.
