# Entwicklung

Diese Seite richtet sich an alle, die Mantado selbst bauen oder daran mitarbeiten wollen. Wer Mantado nur betreiben oder nutzen will, findet die Anleitungen in [docs/de](de/) bzw. [docs/en](en/).

Die verbindliche Spezifikation steht in [KONZEPT.md](KONZEPT.md), alle Entscheidungen mit Begründung in [ENTSCHEIDUNGEN.md](ENTSCHEIDUNGEN.md) (D-001 bis heute), das Designkonzept in [DESIGN.md](DESIGN.md). Die API ist in [packages/api-spec/openapi.yaml](../packages/api-spec/openapi.yaml) beschrieben; der Server prüft jede Anfrage dagegen. Der technische Projektname ist `family-tasks`, deshalb heißen die npm-Pakete `@family-tasks/…`.

## Aufbau

```
packages/
  api-spec/     openapi.yaml, der API-Vertrag
  shared/       Typen, Hybrid Logical Clock, Sync-Client, Ansichten, Wiederholungen, Erinnerungen
    fixtures/   gemeinsame Testfälle für TypeScript und Kotlin (erzeugt von fixtures.test.ts)
    i18n/       englische Übersetzung (der deutsche Text im Code ist der Schlüssel, D-115)
apps/
  server/       Fastify-Server: Auth, Rechte, Sync-Engine, Migrationen, Web Push, Auslieferung der PWA
    test/       Sync-, Rechte-, Auth-, Vertrags-, Datenbank- und Sicherheitstests
  web/          React-PWA mit IndexedDB (Dexie) als lokalem Speicher
  desktop/      Linux-App (Tauri): der Web-Client mit Tray-Symbol, Autostart und Desktop-Meldungen
  android/
    app/        Android-App (Kotlin, Compose, Room); core/ enthält die Regeln aus shared als Port
    wear/       Wear-OS-App (Compose für Wear, Kachel), spricht nur mit der Handy-App
    wearlink/   Nachrichtenformat zwischen Handy und Uhr
deploy/         Stack-Datei für Portainer, Backup, Wiederherstellen, Bereitstellen der APK
docs/           Anleitungen, Konzept, Entscheidungen, Design, Marke
```

## Sync in Kürze

Jedes Gerät schreibt Änderungen zuerst lokal und in eine Outbox. Beim Sync schickt es die Outbox an `POST /api/v1/sync` und bekommt alle Änderungen seit seinem Cursor zurück. Konflikte löst der Server pro Feld: Jedes Feld trägt einen Zeitstempel (Hybrid Logical Clock), der neuere gewinnt. Löschen gewinnt immer und lässt sich durch spätere Änderungen nicht rückgängig machen. Gelöschte Datensätze bleiben 30 Tage als Löschmarkierung erhalten. Die Folgeaufgabe einer wiederkehrenden Aufgabe legt der Server an, mit einer ID, die sich aus der erledigten Aufgabe ergibt (UUID v5); die Apps zeigen dieselbe Aufgabe vorab als Vorschau. Rechte prüft ausschließlich der Server. Ein Gerät erhält nur Datensätze, die sein Nutzer sehen darf, und bekommt eine Entfernungsmeldung, wenn die Sichtbarkeit wegfällt. Neue Daten kündigt der Server über einen Server-Sent-Events-Stream an (`/api/v1/events`).

## Server und Web-Client

Voraussetzung: Node.js 24 oder neuer (getestet mit Node 26). Der Server läuft direkt als TypeScript über Nodes Type Stripping, es gibt für ihn keinen Build-Schritt.

```bash
npm install
```

Server mit automatischem Neustart. Er liest die `.env` im Projektordner, falls vorhanden; ohne `DATA_DIR` liegt die Datenbank unter `apps/server/data`.

```bash
npm run dev:server
```

Web-Client mit Vite (leitet `/api` an `localhost:3000` weiter):

```bash
npm run dev:web
```

Tests (Vitest, gegen echte In-Memory-Server und SQLite-Datenbanken):

```bash
npm test
```

Browsertests (Playwright, D-194): der gebaute Web-Client in Chromium gegen einen echten Server mit leerer Datenbank. Sie decken ab, was Vitest nicht kann: Seitenbreite am Handy, Service Worker, Offline-Speicher und Ziehen. Einmalig den Browser laden:

```bash
npx playwright install --only-shell chromium
```

Dann bauen und testen:

```bash
npm run build && npm run test:e2e
```

Typprüfung aller Pakete:

```bash
npm run typecheck
```

Produktions-Build des Web-Clients nach `apps/web/dist`, den der Server mit ausliefert:

```bash
npm run build
```

Das Docker-Image entsteht aus dem `Dockerfile` im Projektordner; `docker compose up -d --build` baut und startet es lokal.

## Android-App

Gebaut wird mit dem JDK und Android SDK aus [Android Studio](https://developer.android.com/studio). Entweder `apps/android` in Android Studio öffnen oder auf der Kommandozeile (Pfade anpassen; `local.properties` mit `sdk.dir=…` legt Android Studio beim ersten Öffnen an):

```bash
cd apps/android && JAVA_HOME=$HOME/android-studio/jbr ./gradlew :app:assembleRelease
```

Das APK liegt danach unter `apps/android/app/build/outputs/apk/release/`. Zum Signieren einmalig einen Schlüssel erzeugen und `keystore.properties.example` nach `keystore.properties` kopieren und ausfüllen:

```bash
cd apps/android && keytool -genkeypair -v -keystore mantado-release.jks -alias mantado -keyalg RSA -keysize 4096 -validity 10000
```

Schlüssel und `keystore.properties` kommen nicht ins Repository (beide stehen in `.gitignore`). Den Schlüssel gut sichern: Updates lassen sich nur mit demselben Schlüssel über eine installierte App spielen. Für schnelle Tests reicht der Debug-Build (`./gradlew :app:assembleDebug`), signiert mit dem Debug-Schlüssel von Android Studio.

Die App-ID ist `org.mantado.app` (D-132), die Kotlin-Pakete heißen weiter `org.familytasks.*`.

Unit-Tests (Regeln gegen die gemeinsamen Testfälle aus `packages/shared/fixtures`, Sync-Client, Room-Speicher):

```bash
cd apps/android && JAVA_HOME=$HOME/android-studio/jbr ./gradlew :app:testDebugUnitTest
```

Integrationstest gegen einen echten Server. Das Skript startet einen Server mit leerer Datenbank in einem temporären Ordner und spielt mehrere Geräte gegeneinander durch (Sync, Rechte, Kontoverwaltung, Erinnerungen, Anhänge):

```bash
JAVA_HOME=$HOME/android-studio/jbr apps/android/scripts/integration-test.sh
```

Im Emulator erreicht die App einen Server auf dem Entwicklungsrechner unter `http://10.0.2.2:3000`.

## Wear-OS-App

Handy- und Uhr-App müssen dieselbe App-ID haben und mit demselben Schlüssel signiert sein, sonst finden sie sich nicht. Für Release-Builds also beide mit derselben `keystore.properties` bauen:

```bash
cd apps/android && JAVA_HOME=$HOME/android-studio/jbr ./gradlew :app:assembleRelease :wear:assembleRelease
```

Das Uhr-APK liegt unter `apps/android/wear/build/outputs/apk/release/`. Die Capabilities, über die sich Handy und Uhr finden, hält `res/raw/keep.xml` im Release-Build fest; ohne die Datei entfernt der Resource Shrinker sie (D-132).

Das Selbst-Update der Uhr (D-144) lässt sich ohne gekoppeltes Handy im Wear-Emulator prüfen. Debug-Builds haben dafür einen Empfänger, der so tut, als hätte das Handy gerade eine APK geschickt. Eine höhere Version entsteht mit `-PmantadoVersion`:

```bash
cd apps/android && JAVA_HOME=$HOME/android-studio/jbr ./gradlew :wear:assembleDebug -PmantadoVersion=0.9.9
adb -s emulator-5556 push wear/build/outputs/apk/debug/wear-debug.apk /data/local/tmp/w.apk
adb -s emulator-5556 shell run-as org.mantado.app sh -c 'mkdir -p files/update && cp /data/local/tmp/w.apk files/update/incoming.apk'
adb -s emulator-5556 shell am broadcast -n org.mantado.app/org.familytasks.wear.DebugUpdateReceiver -a org.mantado.debug.UPDATE_RECEIVED
```

```bash
cd apps/android && JAVA_HOME=$HOME/android-studio/jbr ./gradlew :wearlink:testDebugUnitTest :wear:testDebugUnitTest :app:testDebugUnitTest
```

## Linux-App

Gebraucht werden Rust (über [rustup](https://rustup.rs)) und einige Entwicklungspakete. Auf Ubuntu und Linux Mint:

```bash
sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev libxdo-dev build-essential curl file
```

Dann im Projektordner:

```bash
npm install && npm run build -w @family-tasks/desktop
```

Das Paket liegt danach unter `apps/desktop/src-tauri/target/release/bundle/deb/`. Zum Entwickeln startet `npm run dev -w @family-tasks/desktop` die App mit dem Vite-Server; der Server braucht dafür `CORS_ORIGINS=http://localhost:5173`.

```bash
cd apps/desktop/src-tauri && cargo test
```

Die Anbindung im Web-Client (Server-Adresse, Posteingang, Meldungen) testet `npm test` mit.

## Builds auf GitHub

- `.github/workflows/image.yml` baut bei jedem Push auf `master` das Server-Image (amd64), nachdem Typecheck, Tests und Browsertests grün sind, und legt es unter `ghcr.io/nero0345/mantado` ab, getaggt mit `latest` und `sha-<kurzer Hash>`. Am 1. jedes Monats wird es ohne Cache neu gebaut, damit es die Sicherheitsupdates von Alpine und Node bekommt.
- `.github/workflows/android.yml` führt bei Änderungen an den Android-Apps oder am gemeinsamen Paket die Unit-Tests aller drei Module aus. Liegt der Signierschlüssel als Secret vor, baut er die signierten APKs für Handy und Uhr und hängt sie 30 Tage als Artefakte an den Lauf (D-126). Die Secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- `.github/workflows/ci.yml` prüft Pull Requests: Typecheck und Tests, die Browsertests, die Unit-Tests aller drei Android-Module und `cargo test` der Linux-App (D-142). Auf `master` läuft davon nur der Teil für die Linux-App, und nur wenn sie sich ändert; den Rest prüfen dort `image.yml` und `android.yml` vor dem Bauen. Pull Requests aus Forks bekommen keine Secrets und nur Leserechte.
- `.github/dependabot.yml` schlägt jeden Montag Updates für npm, Gradle, Cargo, die Actions und das Node-Basisimage vor, kleine Updates gesammelt pro Bereich, große einzeln.
- `.github/workflows/release.yml` baut zu einem Versions-Tag ein Release (D-133, D-134).
- `.github/workflows/apt.yml` legt das Linux-Paket eines veröffentlichten Releases in die apt-Paketquelle auf GitHub Pages (D-134). Die Arbeit macht `.github/scripts/apt-repo.sh`.

## Eine Version veröffentlichen

Der Tag bestimmt die Version aller Teile (D-134): Aus `v1.2.3` wird `versionName` 1.2.3 bei Handy und Uhr, die Version des Linux-Pakets und die Version des Servers. Den `versionCode` rechnet Gradle daraus aus (`((1·1000 + 2)·1000 + 3)·10`, die Uhr +1). Von Hand muss nichts angehoben werden; die Zahlen in den Build-Dateien gelten nur für Builds ohne Tag.

1. In `CHANGELOG.md` einen Abschnitt `## 1.0.0` mit den Änderungen anlegen. Er wird der Text des Releases; die Zeilen darunter bis zum nächsten `## ` holt `.github/scripts/changelog-section.sh` heraus.
2. Alles committen und pushen, dann den Tag setzen und pushen:

```bash
git tag v1.0.0
```

```bash
git push origin v1.0.0
```

3. `release.yml` baut die signierten APKs (über `android.yml`) und das `.deb` und legt einen Entwurf auf der Release-Seite an: `mantado-android-<version>.apk`, `mantado-wear-<version>.apk`, `Mantado_<version>_amd64.deb`, die `output-metadata.json` (Handy) und `output-metadata-wear.json` (Uhr) für den Server und `deploy/publish-apk.sh` und `SHA256SUMS`. Gleichzeitig baut `image.yml` das Image mit den Tags `1.0.0` und `1.0`. Liegt der Tag auf dem neuesten Commit von `master`, bekommt auch `latest` dieses Image, und der Server meldet die Release-Nummer statt des Commits (D-158).
4. Den Entwurf auf GitHub prüfen und veröffentlichen. Fehlt der Abschnitt im Changelog, stehen dort die von GitHub erzeugten Notizen.
5. Ab dann läuft es von selbst: `apt.yml` legt das `.deb` in die Paketquelle, die Linux-Rechner bekommen es mit den Systemupdates. Die Server holen sich Handy- und Uhr-APK innerhalb von sechs Stunden (`APP_UPDATE_REPO`). Die Handys bieten das Update an und bringen die neue Uhr-App selbst auf die Uhr (D-144).

### Einmalig: Signierschlüssel für die APKs

Ohne diese vier Secrets baut `android.yml` keine Release-APKs, und `release.yml` bricht mit „No signed APKs“ ab. Es ist derselbe Schlüssel wie in `apps/android/keystore.properties`. Die Passwörter fragt `gh` verdeckt ab, sie landen weder in der Shell-Historie noch in einer Datei:

```bash
cd apps/android && base64 -w0 mantado-release.jks | gh secret set ANDROID_KEYSTORE_BASE64 --repo nero0345/mantado
```

```bash
gh secret set ANDROID_KEY_ALIAS --repo nero0345/mantado --body mantado
```

```bash
gh secret set ANDROID_KEYSTORE_PASSWORD --repo nero0345/mantado
```

```bash
gh secret set ANDROID_KEY_PASSWORD --repo nero0345/mantado
```

`gh secret list --repo nero0345/mantado` zeigt danach die Namen (nie die Werte). Beim nächsten Push auf die Android-Apps hängt `android.yml` signierte APKs an den Lauf.

### Einmalig: Schlüssel für die Paketquelle

`apt.yml` signiert die Paketquelle mit einem eigenen GPG-Schlüssel, der als Secret `APT_SIGNING_KEY` im Repository liegt. Er entsteht in einem eigenen Schlüsselbund (`--homedir`), damit er nicht zwischen den persönlichen Schlüsseln liegt und der Export nur ihn erwischt. Er hat kein Passwort, weil GitHub Actions damit ohne Eingabe signieren muss. Gebraucht wird er erst, wenn ein Release veröffentlicht wird; anlegen kann man ihn jederzeit.

```bash
mkdir -m 700 -p ~/.mantado-apt-gnupg
```

```bash
gpg --homedir ~/.mantado-apt-gnupg --batch --passphrase '' --quick-gen-key "Mantado apt repository" rsa4096 sign never
```

```bash
gpg --homedir ~/.mantado-apt-gnupg --armor --export-secret-keys | gh secret set APT_SIGNING_KEY --repo nero0345/mantado
```

Den Ordner `~/.mantado-apt-gnupg` so sichern wie den Android-Schlüssel. Ein neuer Schlüssel ginge zwar, aber jeder Rechner mit der Paketquelle müsste dann den neuen öffentlichen Schlüssel holen, sonst lehnt apt die Quelle ab.

GitHub Pages gibt es im kostenlosen Tarif nur für öffentliche Repositorys; solange `mantado` privat ist, fehlt die Einstellung. Nach dem Öffentlich-Schalten und dem ersten veröffentlichten Release (erst dann legt `apt.yml` den Branch `gh-pages` an) unter Settings → Pages bei „Source“ „Deploy from a branch“ wählen, dann den Branch `gh-pages` und den Ordner `/ (root)`. Die Paketquelle liegt danach unter `https://nero0345.github.io/mantado/apt`, der öffentliche Schlüssel unter `…/apt/mantado.gpg`. Die Quelle behält die letzten fünf Versionen; `sudo apt install mantado=<version>` geht so auch zurück.

Der Server meldet seine Version unter `/api/v1/health`: bei einem Release die Versionsnummer, sonst `sha-<Commit>`, aus dem Projektordner gestartet `dev`.

## Konfiguration

Alle Einstellungen kommen aus Umgebungsvariablen, siehe [.env.example](../.env.example). Im Code stehen keine Geheimnisse, die echte `.env` gehört nicht ins Repository.

## Übersetzungen

Der deutsche Text im Code ist der Schlüssel, die englische Fassung steht in `packages/shared/i18n/mantado.en.json`. Ein Test (`packages/shared/src/i18n.test.ts`) findet alle Aufrufe von `t('…')`, `tr("…")` und `N_('…')` in Web, Server, App und Uhr und prüft, dass jeder Text übersetzt ist und Platzhalter wie `{name}` erhalten bleiben.

## Screenshots

Die Bilder auf den Startseiten erzeugt `docs/screenshots/make-screenshots.mjs`. Es füllt einen leeren Server mit erfundenen Beispieldaten und fotografiert die Web-App mit Firefox im Headless-Modus. Gebraucht werden nur Firefox und Node. Server mit leerem Datenordner starten:

```bash
DATA_DIR=/tmp/mantado-shots WEB_DIR=apps/web/dist PORT=3998 TRUST_PROXY=false ADMIN_USERNAME=admin ADMIN_DISPLAY_NAME=Anna ADMIN_PASSWORD=dev-admin-password node apps/server/src/main.ts
```

In einem zweiten Terminal:

```bash
node docs/screenshots/make-screenshots.mjs en
```

Für die deutschen Bilder den Server mit einem neuen leeren Ordner starten und das Skript mit `de` aufrufen.

Die Bilder der Widgets und der Uhr (`*-phone-widgets.png`, `*-watch.png`) entstehen im Emulator. `make-screenshots.mjs en --seed-only` füllt den Server nur, ohne Firefox; dann in der Handy-App mit `http://10.0.2.2:3998` als „admin“ anmelden und den Startbildschirm aufnehmen. Die Uhr braucht kein gekoppeltes Handy: `docs/screenshots/watch-snapshot.mjs` schreibt Annas Liste so, wie die Uhr sie vom Handy speichert; die Befehle stehen oben in der Datei. Zugeschnitten (bei der Uhr mit runder Maske) sind die Bilder von Hand, zum Beispiel mit Pillow.

## Hilfe in den Apps

Die Texte der Hilfe (D-139) stehen in `packages/shared/help/help.json`, jeder Eintrag auf Deutsch und Englisch. Web, Linux-App und Android lesen dieselbe Datei; `platforms` beschränkt einen Eintrag auf `web`, `desktop` oder `android`. Absätze trennt eine Leerzeile, Zeilen mit `- ` werden eine Liste. Die `id` nicht umbenennen, die Fragezeichen in den Apps verweisen darauf (`HELP_LINKS` im Web, `Help.RECURRENCE` usw. auf Android). `help.test.ts` und `HelpTest.kt` prüfen beide Sprachen und die verlinkten Einträge.

## Werbeclip

Den 13 Sekunden langen Clip (D-138) beschreibt `docs/promo/clip.html` als eine Szene, die zu jeder Zeit dasselbe Bild zeichnet. `docs/promo/make-clip.mjs` fotografiert sie Bild für Bild mit Firefox, erzeugt die Geräusche selbst und setzt beides mit ffmpeg zusammen. Gebraucht werden Firefox, ffmpeg und Node, ein Server nicht:

```bash
node docs/promo/make-clip.mjs de
```

Das schreibt `docs/promo/mantado-de.mp4` (1080×1920, 30 Bilder pro Sekunde), mit `en` die englische Fassung. Zum Ausprobieren gibt es einzelne Standbilder: `node docs/promo/make-clip.mjs de 4.9 7.9` legt `docs/promo/still-de-4.9.png` und `…-7.9.png` ab.
