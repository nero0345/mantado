# Checkliste für die Veröffentlichung

Was noch zu tun ist, bevor das Repository öffentlich wird. Stand 08.12.2026. Diese Datei selbst kommt vor dem Umschalten weg oder wird auf das Erledigte gekürzt.

## Muss vor dem Umschalten erledigt sein

- [x] **Lizenz:** AGPL-3.0-or-later (D-141). Text in `LICENSE`, Urheber und die Zusatzerlaubnis für die Google-Play-Dienste in `NOTICE`, die Lizenz steht in allen `package.json`, in `Cargo.toml`, im `.deb` und im Image. Die Abhängigkeiten passen: npm fast alles MIT, ISC, BSD oder Apache, dazu `web-push` (MPL-2.0), libvips in `sharp` (LGPL-3.0) und die Schriften (OFL-1.1); Android-Bibliotheken Apache-2.0; die direkten Rust-Abhängigkeiten MIT oder Apache.
- [x] **Persönliches aus den Dateien entfernt:** Domain und Notizen zur eigenen Installation stehen nur noch in `privat/INBETRIEBNAHME.md` (von git ignoriert, liegt nur auf dem eigenen Rechner), `KONZEPT.md` und `LocalNetworkTest.kt` nennen `mantado.example.org`, die Tests heißen „Clara“ statt „Erik“. D-095 nennt das Repository noch „privat“; das ist der Stand vom 23.11.2026 und bleibt so.
- [x] **Neues Repository ohne alte Historie** (D-141). Alle bisherigen Commits tragen die private Gmail-Adresse. Das bisherige Repository wird zu `mantado-archiv` und bleibt privat, das neue `mantado` beginnt mit einem einzigen Commit unter `9274495+nero0345@users.noreply.github.com`. Reihenfolge:
  1. GitHub → Settings → Emails: „Keep my email addresses private“ und „Block command line pushes that expose my email“ sind schon an (geprüft am 07.12.2026). Die Gmail-Adresse ist gar nicht im GitHub-Konto eingetragen, deshalb hat die Sperre die bisherigen Pushes nicht aufgehalten und die alten Commits sind keinem Konto zugeordnet.
  2. Erledigt am 07.12.2026: `gh repo rename mantado-archiv -R nero0345/mantado`, danach `gh repo create nero0345/mantado --private` mit derselben Beschreibung, Issues an, Wiki aus.
  3. Erledigt am 07.12.2026, Anfangscommit `2a7b8ca`, GitHub erkennt die Lizenz als AGPL-3.0. Lokal: `git remote rename origin archiv`, Adresse von `archiv` auf `mantado-archiv` setzen, `git checkout --orphan neu`, Commit mit der noreply-Adresse, alten `master` in `archiv-master` umbenennen, `neu` in `master`, `origin` auf das neue Repository setzen und pushen. `privat/` ist ignoriert und bleibt, wie es ist.
  4. Erledigt am 07.12.2026: Im neuen Repository die vier `ANDROID_…`-Secrets neu setzen (Befehle in `docs/ENTWICKLUNG.md`). Secrets lassen sich nicht übertragen.
  5. Erledigt am 07.12.2026: Paket `mantado` → Package settings → „Manage Actions access“: Repository `mantado` mit **Write** hinzufügen, sonst darf `image.yml` dort nicht pushen. Das Paket ist bis dahin mit `mantado-archiv` verbunden.
  6. Erledigt am 07.12.2026: Den Token „Portainer Mantado“ (fine-grained) auf das neue Repository `mantado` umstellen. Er hängt am alten Repository und zeigt nach dem Umbenennen auf `mantado-archiv`; „Pull and redeploy“ ginge sonst nicht mehr. Nach dem Öffentlich-Schalten braucht Portainer ihn gar nicht mehr.
  7. Erledigt am 07.12.2026 (Tag auf `0c7b42f`, alles grün, das `.deb` enthält jetzt `copyright` und `LICENSE` unter `/usr/share/doc/mantado`): Den Probelauf wiederholen: Tag `v0.9.6` im neuen Repository pushen, Entwurf prüfen. Der alte Entwurf und Tag bleiben in `mantado-archiv`.
  Künftig wird mit der noreply-Adresse committet. Der Umzug geht auch, solange das neue Repository privat ist.
- [x] **Repository auf öffentlich stellen**, am 08.12.2026. `mantado-archiv` bleibt privat.
- [x] **Docker-Image öffentlich machen** (08.12.2026, `docker pull` ohne Anmeldung geht): Paket `mantado` auf GitHub → Package settings → Change visibility → Public. Danach braucht Portainer für das Image keinen Token mehr.
- [x] **Gerätetest** von Handy und Uhr mit der neuen App-ID `org.mantado.app` (07.12.2026, alles in Ordnung). Die Uhr 0.6.2 mit den Knöpfen oben (D-133) muss noch auf die echte Uhr.
- [x] **Schlüssel für die apt-Paketquelle** erzeugt (`~/.mantado-apt-gnupg`, Schlüssel-ID `70A7046F47BD0B67`) und als Secret `APT_SIGNING_KEY` hinterlegt, am 07.12.2026. Den Ordner sichern wie den Android-Schlüssel.
- [x] **Signierschlüssel als Secrets** hinterlegt (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, am 07.12.2026). Der erste Lauf von `android.yml` damit hat Handy- und Uhr-APK mit demselben Zertifikat signiert wie die lokalen Release-Builds.
- [x] **Erste Version auf GitHub Releases:** 0.9.6 am 08.12.2026 veröffentlicht. Tag `v…` pushen, den Entwurf prüfen und veröffentlichen (Ablauf in `docs/ENTWICKLUNG.md`). Die Versionen kommen aus dem Tag (D-134). Die Workflows `release.yml` und `apt.yml` sind bis dahin noch nie gelaufen; beim ersten Tag genau hinschauen. Die APKs werden mit dem Schlüssel aus den Secrets signiert, also demselben wie die bisher installierten Apps. Der erste `versionCode` aus dem Tag ist viel größer als die bisherigen (16 bzw. 4), das ist gewollt.
  - Probelauf am 07.12.2026 mit `v0.9.6`: `release.yml` und `image.yml` grün, der Entwurf „Mantado 0.9.6“ hat beide APKs (versionCode 90060/90061, signiert wie die lokalen Builds), das `.deb`, `output-metadata.json` und `SHA256SUMS`, der Text kommt aus dem Changelog. Beim Veröffentlichen brach `apt.yml` ab, weil `apt-ftparchive` auf dem Runner fehlt; der Workflow installiert jetzt `apt-utils`, der zweite Lauf war grün.
- [x] **GitHub Pages eingeschaltet** (Branch `gh-pages`), am 08.12.2026. Mit den Befehlen aus `docs/de/linux.md` findet ein frisches Debian 12 Mantado 0.9.6 und nimmt die Signatur an.
- [ ] **Automatisches APK-Update des Servers prüfen:** Nach dem ersten Release sollte im Server-Log `android app updated from GitHub` stehen. Solange das Repository privat ist, findet der Server dort nichts und bleibt still.
- [x] **Abschnitt „Status“ in beiden READMEs** verweist auf die Releases (08.12.2026).
- [ ] Diese Datei auf das Offene kürzen oder entfernen, wenn alles erledigt ist.
- [ ] **Anleitungen von außen prüfen:** in einem privaten Browserfenster den Schnellstart aus der README ausführen (die `curl`-Befehle gehen erst, wenn das Repository öffentlich ist) und den Stack in Portainer ohne Token aus dem Repository anlegen.

## Sollte bald danach kommen

- [ ] **Vorschaubild hochladen:** `docs/brand/social-preview.png` unter Settings › General › Social preview. Dann zeigen geteilte Links zum Repository das Bild statt des GitHub-Standards.
- [x] **`SECURITY.md`** ist da (D-133).
- [x] „Private vulnerability reporting“ ist an (08.12.2026).
- [x] **`CONTRIBUTING.md`** (Englisch und Deutsch) und **Vorlagen für Issues** (Fehler, Wunsch, Sicherheitslücken verweisen auf die vertrauliche Meldung), D-142.
- [x] **CI für Pull Requests** (`ci.yml`) und **Dependabot** (`dependabot.yml`), D-142.
- [x] „Dependabot alerts“ und „Dependabot security updates“ sind an (07.12.2026), damit Sicherheitsupdates auch außerhalb des Wochenrhythmus kommen. Auf GitHub unter Settings → Advanced Security (hieß früher „Code security“), oder mit `gh api -X PUT repos/nero0345/mantado/vulnerability-alerts` und danach `gh api -X PUT repos/nero0345/mantado/automated-security-fixes`.
- [x] **`CHANGELOG.md`** mit dem Abschnitt `## 0.9.6` für das erste Release; `release.yml` nimmt den Abschnitt der jeweiligen Version als Text des Releases.
- [x] **Screenshots** der Web-App auf beiden Startseiten, erzeugt mit `docs/screenshots/make-screenshots.mjs` (D-133).
- [x] **Screenshots** der Widgets und der Uhr in beiden READMEs (`*-phone-widgets.png`, `*-watch.png`), aufgenommen im Emulator mit denselben erfundenen Beispieldaten (`make-screenshots.mjs --seed-only`, `watch-snapshot.mjs`).
- [x] **Werbeclip** auf Deutsch und Englisch in `docs/promo/` (D-138). Für GitHub lässt er sich in die README ziehen, dann lädt GitHub ihn hoch und zeigt ihn als Video. **Offen:** Das geht nur im Editor auf github.com, die README zeigt ihn noch nicht.
- [x] **Releases automatisch bauen:** `release.yml` und Versions-Tags am Image (D-133).
- [x] **Namen vereinheitlichen:** `docker-compose.yml` übernimmt alles aus dem Stack, Container `mantado`, Volume `mantado-daten` (D-133). Eure Installation in Portainer ist davon nicht betroffen.
- [x] **Admin-Passwort ohne App zurücksetzen:** `docker exec mantado mantado-admin reset-password <name>` (D-133). Wirkt auf dem Server erst nach dem nächsten Image-Update.
- [x] **Versionen** kommen jetzt aus dem Tag, für alle Apps gleich (D-134). Das Anheben der Linux-App von Hand entfällt.

## Kann später kommen

- [x] Android-Updates über [Obtainium](https://github.com/ImranR98/Obtainium) in der Android-Anleitung erklärt (D-133).
- [x] **Image auch für arm64** (Raspberry Pi), am 08.12.2026 eingeschaltet (D-151). `image.yml` startet das arm64-Image vor dem Hochladen unter Emulation. Offen: einmal auf einem echten Pi starten.
- [ ] F-Droid. Braucht reproduzierbare Builds; die Play-Dienste der Uhr-Verbindung gelten dort als unfrei, die App bräuchte also eine Variante ohne Uhr.
- [ ] **Google Play:** einmalig 25 US-Dollar für das Entwicklerkonto. Neue private Konten müssen die App vor der Freigabe 14 Tage lang mit mindestens 12 Testern in einem geschlossenen Test laufen lassen. Uhr und Handy könnten dann über Play aktualisieren. Die Feature-Grafik liegt schon bereit: `docs/brand/play/feature-graphic-de.png` und `-en.png`.
- [ ] **Android-Entwicklerverifizierung:** Google verlangt ab 2027 weltweit, dass Apps auch außerhalb von Play von einem verifizierten Entwickler stammen. Für wenige Geräte gibt es eine kostenlose Stufe, für die freie Verteilung ein verifiziertes Konto (25 US-Dollar). Vor dem ersten öffentlichen Release den Stand prüfen und das Konto anlegen. Stand 08.12.2026: Seit dem 30.09.2026 gilt es in Brasilien, Indonesien, Singapur und Thailand, weltweit ab 2027. Ohne Verifizierung bleibt die Installation per adb und über einen eigenen Ablauf mit Wartezeit möglich. Ein kostenloses Konto für Hobbyentwickler reicht für bis zu 20 Geräte.
- [ ] Eine Demo-Instanz mit Beispieldaten, die sich jede Nacht zurücksetzt.
