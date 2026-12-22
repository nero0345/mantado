# Offene Punkte nach der Veröffentlichung

Mantado ist seit dem 08.12.2026 öffentlich (Repository, Image, apt-Paketquelle, Releases ab 0.9.6). Hier steht nur noch, was offen ist. Erledigtes steht in der Git-Historie dieser Datei und in den Entscheidungen (D-133, D-141, D-142, D-151). Den Test auf echten Geräten führt [GERAETETEST.md](GERAETETEST.md). Stand 22.12.2026.

## Bald

- [ ] **Anleitungen von außen prüfen:** in einem privaten Browserfenster den Schnellstart aus der README ausführen und den Stack in Portainer ohne Token aus dem Repository anlegen.
- [ ] **Werbeclip in die READMEs:** Die Clips aus `docs/promo/` (D-138) im Editor auf github.com in die README ziehen; GitHub lädt sie hoch und zeigt sie als Video. Von der Kommandozeile geht das nicht.
- [ ] **Android-Entwicklerverifizierung:** Das Konto bald anlegen (Stand 22.12.2026). Seit dem 30.09.2026 prüfen zertifizierte Geräte in Brasilien, Indonesien, Singapur und Thailand Apps aus teilnehmenden Stores. 2027 kommen weltweit alle Apps dazu, auch direkt geladene APKs. Google nennt dafür [keinen Monat](https://developer.android.com/developer-verification), [heise](https://www.heise.de/en/news/Starting-January-2027-Google-expands-Android-developer-verification-worldwide-11534186.html) berichtet von Januar 2027. Danach lässt sich eine nicht registrierte App nur noch mit adb oder über einen eigenen Ablauf mit einem Tag Wartezeit installieren, und auch Updates schlagen sonst fehl.
  - Kontoart: Das kostenlose Konto verlangt keinen Ausweis, reicht aber nur für 50 Geräte, die jeweils zustimmen müssen. Für den offenen Download über GitHub braucht es das volle Konto (25 US-Dollar, Ausweis und Adressnachweis). Vom kostenlosen kann man später wechseln.
  - Danach in der [Android Developer Console](https://developer.android.com/developer-verification/guides/android-developer-console) den Paketnamen `org.mantado.app` und den SHA-256-Fingerabdruck des Signierschlüssels eintragen. Die Konsole kann verlangen, eine mit dem Schlüssel signierte APK hochzuladen. Für Uhren gilt die Pflicht außerhalb von Play bisher nicht.

## Später

- [ ] **arm64-Image auf einem echten Raspberry Pi starten.** Gebaut wird es seit D-151 und vor dem Hochladen unter Emulation gestartet.
- [ ] **Demo-Instanz** mit Beispieldaten, die sich jede Nacht zurücksetzt.
- [ ] **F-Droid.** Braucht reproduzierbare Builds; die Play-Dienste der Uhr-Verbindung gelten dort als unfrei, die App bräuchte also eine Variante ohne Uhr.
- [ ] **Google Play,** derzeit nicht geplant. Einmalig 25 US-Dollar für das Entwicklerkonto; neue private Konten müssen die App vor der Freigabe 14 Tage lang mit mindestens 12 Testern in einem geschlossenen Test laufen lassen. Uhr und Handy könnten dann über Play aktualisieren. Die Feature-Grafik liegt bereit: `docs/brand/play/feature-graphic-de.png` und `-en.png`.

## Dauerhaft wichtig

Den Android-Signierschlüssel (`*.jks`, Passwort nicht im Repository) und den Ordner `~/.mantado-apt-gnupg` mit dem Schlüssel der apt-Paketquelle (ID `70A7046F47BD0B67`) sicher aufbewahren. Ohne den Android-Schlüssel lassen sich installierte Apps nicht mehr aktualisieren, ohne den apt-Schlüssel müssten alle Linux-Nutzer der Paketquelle neu vertrauen. Beide liegen zusätzlich als Secrets im Repository (`ANDROID_…`, `APT_SIGNING_KEY`), lassen sich dort aber nicht wieder auslesen.
