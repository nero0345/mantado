# Server betreiben

[English](../en/server-operation.md) · [Zur Übersicht](../../README.de.md)

Diese Seite geht davon aus, dass der Server wie unter [Server installieren](server-installation.md) eingerichtet ist. Die Befehle laufen im Ordner mit `compose.yml` und `.env`.

## Einstellungen

Alle Einstellungen kommen aus Umgebungsvariablen, in der `.env` oder in Portainer unter „Environment variables“. Nach einer Änderung den Container neu erstellen:

```bash
docker compose up -d
```

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_DISPLAY_NAME` | leer | Erstes Admin-Konto. Gilt nur, solange die Datenbank keine Nutzer hat. |
| `PUBLIC_URL` | (Pflicht) | Öffentliche Adresse, für Einladungslinks und als Kontakt für die Push-Dienste. |
| `MANTADO_PORT` | `3000` | Port auf dem Host. |
| `MANTADO_BIND` | `0.0.0.0` | Schnittstelle für diesen Port. `127.0.0.1`, wenn der Reverse Proxy auf demselben Host läuft. |
| `TRUST_PROXY` | `true` | Welche Proxys die Client-Adresse melden dürfen. `true` = Proxys mit privater Adresse, `false` = keiner, oder eine Liste von Adressen. |
| `TZ` | `Europe/Berlin` | Zeitzone des Servers. Darin werden Erinnerungen, „heute“ und ganztägige Erinnerungen berechnet, egal wo ein Gerät gerade ist. |
| `MAX_ATTACHMENT_MB` | `25` | Größe eines Anhangs höchstens. |
| `ATTACHMENT_STORAGE_GB` | `10` | Platz für alle Anhänge zusammen, `0` = unbegrenzt. Ist er voll, lehnt der Server Uploads ab. Die Belegung steht unter Einstellungen → Speicher für Anhänge. |
| `LOGIN_RATE_LIMIT_PER_MINUTE` | `10` | Anmeldeversuche pro Adresse und Minute. |
| `TOMBSTONE_RETENTION_DAYS` | `30` | Nach so vielen Tagen werden gelöschte Datensätze endgültig entfernt. So lange lassen sie sich unter „Zuletzt gelöscht“ zurückholen. |
| `BACKUP_WARN_DAYS` | `3` | Ist das letzte Backup älter als so viele Tage, bekommen alle Admins eine Benachrichtigung, siehe [unten](#warnung-wenn-backups-ausbleiben). `0` = aus. |
| `MAX_CLOCK_DRIFT_SECONDS` | `600` | Änderungen, die weiter in der Zukunft liegen (falsche Uhr am Gerät), bekommen stattdessen die Serverzeit. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | leer | Schlüssel für Benachrichtigungen im Browser. Leer heißt: Der Server erzeugt sie beim ersten Start und speichert sie in der Datenbank. Neue Schlüssel machen alle Browser-Anmeldungen für Benachrichtigungen ungültig. |
| `VAPID_SUBJECT` | `PUBLIC_URL` | Kontakt für die Push-Dienste (`https://` oder `mailto:`). |
| `WEBPUSH_EXTRA_HOSTS` | leer | Browser-Anmeldungen dürfen nur auf die Push-Dienste von Chrome, Vivaldi, Firefox, Safari und Edge zeigen. Weitere Hosts mit Komma getrennt, etwa für einen eigenen Push-Server. Meist leer. |
| `APP_UPDATE_REPO` | `nero0345/mantado` | GitHub-Repository, dessen veröffentlichte Releases der Server als Update der Handy- und Uhr-App anbietet, siehe [unten](#android-app-zum-herunterladen-anbieten). Leer = aus. |
| `CORS_ORIGINS` | leer | Weitere Web-Adressen, die die API aufrufen dürfen. Nur für die Entwicklung. |
| `LOG_LEVEL` | `info` | `trace`, `debug`, `info`, `warn`, `error` oder `silent`. |
| `MANTADO_TAG` | `latest` | Version des Images (nur beim fertigen Image). |

Ausgehende HTTPS-Verbindungen braucht der Server für Benachrichtigungen im Browser und, alle sechs Stunden, für die Frage nach einer neuen Android-App bei GitHub (`api.github.com` und `github.com`, ohne Daten über dich; aus mit leerem `APP_UPDATE_REPO`). Sonst verlässt nichts den Server.

## Updates

Mit dem fertigen Image:

```bash
docker compose pull
```

```bash
docker compose up -d
```

In Portainer: den Stack öffnen, „Pull and redeploy“ und dabei „Re-pull image“ einschalten. Migrationen der Datenbank laufen beim Start von selbst. Vor einem Update lohnt sich ein Backup, es dauert nur ein paar Sekunden.

Wer selbst baut: `git pull`, dann `docker compose up -d --build`.

GitOps-Updates in Portainer bleiben besser aus. Portainer würde einen neuen Commit sofort ausrollen, während GitHub das passende Image vielleicht noch baut.

Am 1. jedes Monats wird das Image mit den aktuellen Sicherheitsupdates von Alpine und Node neu gebaut. So ein Update bringt keine neuen Funktionen, sollte aber trotzdem eingespielt werden.

**Zurück zu einer älteren Version:** `MANTADO_TAG` auf das Tag eines älteren Images setzen (zum Beispiel `sha-c677ffe`, siehe die Paketseite auf GitHub) und neu starten. Hat die neuere Version die Datenbank schon migriert, vorher das Backup von vor dem Update zurückspielen.

## Backup

Alles liegt im Daten-Volume: die Datenbank (samt den Schlüsseln für Benachrichtigungen) und die Anhänge. Datenbank und Anhänge gehören zusammen; eine Sicherung nur der Datenbank verweist auf Dateien, die dann fehlen.

`deploy/backup.sh` hält den Container für ein paar Sekunden an, packt das ganze Volume in ein `.tgz`-Archiv und startet den Container wieder. `deploy/restore.sh` spielt ein Archiv zurück. Beide laufen auf dem Docker-Host selbst, nicht im Container, meist als root.

### Einrichten

Die Skripte in einen Ordner auf dem Host holen, zum Beispiel `/opt/mantado`:

```bash
sudo mkdir -p /opt/mantado && cd /opt/mantado
```

```bash
sudo curl -fsSLO https://raw.githubusercontent.com/nero0345/mantado/master/deploy/backup.sh
```

```bash
sudo curl -fsSLO https://raw.githubusercontent.com/nero0345/mantado/master/deploy/restore.sh
```

```bash
sudo chmod 755 backup.sh restore.sh
```

Einmal von Hand sichern. Beim ersten Lauf lädt Docker das kleine `alpine`-Image.

```bash
sudo /opt/mantado/backup.sh
```

Am Ende steht `backup ok: /opt/mantado/backups/mantado-<Zeit>.tgz`. Container und Volume findet das Skript selbst. Einstellungen gibt man vor dem Befehl an:

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `MANTADO_CONTAINER` | `mantado` | Name des Containers, nur nötig, wenn er umbenannt wurde. |
| `MANTADO_VOLUME` | das Volume an `/data` | Nur nötig, wenn die Daten in einem Ordner statt in einem Volume liegen. |
| `BACKUP_DIR` | `/opt/mantado/backups` | Wohin die Archive kommen. |
| `KEEP_DAYS` | `14` | Wie viele Tage Archive aufgehoben werden. |

Beispiel: `BACKUP_DIR=/srv/backup/mantado /opt/mantado/backup.sh`.

Die Archive enthalten alles, auch die Anmeldungen aller Geräte. Ordner und Archive sind deshalb nur für root lesbar (`drwx------` und `-rw-------`).

### Jede Nacht

```bash
sudo crontab -e
```

Ans Ende diese Zeile, danach eine Leerzeile:

```text
30 3 * * * /opt/mantado/backup.sh >> /var/log/mantado-backup.log 2>&1
```

Cron rechnet in der Zeitzone des Hosts (`date` zeigt sie). Am nächsten Morgen sollte in `/var/log/mantado-backup.log` eine Zeile mit `backup ok` stehen.

Die Archive liegen auf demselben Rechner wie der Server. `BACKUP_DIR` deshalb auf eine andere Platte legen oder die Archive woandershin kopieren lassen, etwa mit der Sicherung der ganzen VM oder des Containers.

Die Skripte sind nicht Teil des Images. Ändern sie sich, holt man sie neu; ein Update des Containers ersetzt sie nicht.

### Warnung, wenn Backups ausbleiben

Nach jedem fertigen Archiv hinterlässt `backup.sh` die Uhrzeit im Daten-Volume. Admins sehen sie unter Einstellungen → Backup. Liegt das letzte Backup länger als drei Tage zurück (`BACKUP_WARN_DAYS`), bekommen alle Admins eine Benachrichtigung, danach höchstens eine pro Woche, bis wieder ein Backup gelaufen ist.

Wer `backup.sh` schon länger benutzt, muss es dafür einmal neu holen (der `curl`-Befehl oben). Bis dahin steht in den Einstellungen „Kein Backup bekannt“, und es kommt keine Warnung. Auch `restore.sh` neu holen: Die ältere Fassung setzt beim Zurückspielen den Zeitpunkt auf einen früheren Lauf zurück. Backups auf anderem Weg, etwa von der ganzen VM, sieht der Server nicht.

Ein Update des Servers tauscht die beiden Skripte nicht aus, denn sie liegen auf dem Host und nicht im Image. Braucht eine spätere Version neuere, steht unter Einstellungen → Backup ein Hinweis. Dann beide neu holen; nach dem nächsten Backup verschwindet der Hinweis.

### Wiederherstellen

```bash
sudo /opt/mantado/restore.sh /opt/mantado/backups/mantado-2026-12-06_0330.tgz
```

Das Skript fragt einmal nach, hält den Container an, sichert den aktuellen Stand als `mantado-before-restore-<Zeit>.tgz` neben das Archiv, ersetzt den Inhalt des Volumes durch das Archiv und startet den Container wieder. Im Log steht danach `backup restored: all devices resync`.

Was die Geräte davon merken:

- Alle Apps und Browser gleichen beim nächsten Kontakt alles neu ab.
- Was nach dem Backup auf dem Server landete, ist weg, auch auf den Geräten.
- Änderungen, die ein Gerät noch nicht abgeschickt hatte (offline gemacht), schickt es danach nach.
- Geräte, die sich erst nach dem Backup angemeldet haben, müssen sich neu anmelden.

## Logs

```bash
docker compose logs -f
```

oder `docker logs -f mantado`. Der fertige Stack begrenzt das Log auf 3 Dateien zu 10 MB. Änderungen, die der Server abgelehnt hat, stehen dort als `change refused` mit Nutzer, Gerät und Grund. Das hilft, wenn jemand meldet, dass etwas „nicht gespeichert“ wurde.

## Nutzer und Geräte

Unter Einstellungen verwalten Admins die Konten: anlegen, umbenennen, zum Admin machen, Passwort neu setzen, deaktivieren. Wer ein Konto zum Admin macht oder ein Passwort neu setzt, bestätigt das mit dem eigenen Passwort. Ein deaktiviertes Konto ist sofort auf allen Geräten abgemeldet.

Mit „Alles löschen“ (Einstellungen, nur für Admins, mit dem eigenen Passwort bestätigt) leert ein Admin den Server: Alle Aufgaben, Projekte und Einkaufslisten verschwinden, auch die der anderen, mit Kommentaren und Anhängen. Konten, Geräte, Labels und Einstellungen bleiben, niemand muss sich neu anmelden. Die Geräte räumen beim nächsten Abgleich auf. Die Anhänge belegen noch 30 Tage Platz auf der Platte, dann löscht der Server sie wie alles andere Gelöschte. Rückgängig machen lässt sich das nur mit einem Backup.

Jedes Gerät hat eine eigene Anmeldung. Unter Einstellungen → Geräte sieht jede Person ihre Geräte und kann ein verlorenes sperren. Wer sein Passwort ändert, meldet damit alle anderen Geräte ab.

Unter Einstellungen → Zweiter Faktor kann jede Person einschalten, dass zum Anmelden zusätzlich ein Code aus einer Authenticator-App nötig ist. Wer Handy und Wiederherstellungscodes verliert, braucht einen Admin: Setzt der das Passwort neu, ist der zweite Faktor aus. Beim eigenen Passwort eines Admins gilt das nicht, dann hilft der Befehl im nächsten Abschnitt.

Andere Programme melden sich mit einem Zugangsschlüssel an statt mit einem Passwort, siehe [Home Assistant und andere Programme](home-assistant.md).

### Admin-Passwort vergessen

Kommt kein Admin mehr hinein, setzt man das Passwort auf dem Server neu. Erst die Konten anzeigen:

```bash
docker exec mantado mantado-admin users
```

Dann das Passwort eines Kontos zurücksetzen:

```bash
docker exec mantado mantado-admin reset-password alex
```

Der Befehl gibt ein neues Zufallspasswort aus und meldet alle Geräte dieses Kontos ab. Einen zweiten Faktor schaltet er aus. Damit anmelden und unter Einstellungen ein eigenes Passwort setzen. Der Server kann dabei weiterlaufen.

## Android-App zum Herunterladen anbieten

Der Server kann die Android-App und die Uhr-App selbst anbieten. Die Web-App zeigt dann in den Einstellungen „Android-App herunterladen“ und „Uhr-App herunterladen“. Installierte Handy-Apps weisen auf eine neuere Version hin (sie fragen höchstens alle sechs Stunden; installiert wird weiter von Hand) und bringen eine neuere Uhr-App selbst auf die gekoppelte Uhr (siehe [Uhr](uhr.md#updates)).

Von Haus aus kümmert sich der Server selbst darum. Eine halbe Minute nach dem Start und dann alle sechs Stunden schaut er sich das neueste veröffentlichte [Release](https://github.com/nero0345/mantado/releases) auf GitHub an. Hat es eine neuere Handy- oder Uhr-APK als die, die der Server anbietet, lädt er sie herunter, prüft sie gegen die `SHA256SUMS` des Releases und bietet sie ab dann an. Im Log steht dann `android app updated from GitHub` bzw. `watch app updated from GitHub`; ist GitHub nicht erreichbar, eine Warnung, und der Server versucht es später wieder.

**Von Hand:** Bei leerem `APP_UPDATE_REPO` oder für eine selbst gebaute App stellt man die APKs selbst bereit. Gebraucht werden die Handy-APK mit der `output-metadata.json` und die Uhr-APK mit der `output-metadata-wear.json`. Alle vier hängen an jedem Release; in einen gemeinsamen Ordner herunterladen. Fehlt das Paar der Uhr, wird nur die Handy-App bereitgestellt und umgekehrt. `deploy/publish-apk.sh` kopiert alles ins Daten-Volume, ein Neustart ist nicht nötig:

```bash
deploy/publish-apk.sh /pfad/zum/ordner-mit-apk
```

Ohne Ordner nimmt das Skript die Build-Ausgabe des Checkouts (`apps/android/app/build/outputs/apk/release/` und `apps/android/wear/build/outputs/apk/release/`). Es läuft dort, wo Docker läuft; man holt es wie die Backup-Skripte (`https://raw.githubusercontent.com/nero0345/mantado/master/deploy/publish-apk.sh`). Läuft der Server auf einem anderen Rechner, vorne `DOCKER_HOST=ssh://benutzer@host` angeben.

Eine von Hand bereitgestellte APK bleibt, bis ein Release auf GitHub eine höhere Version hat. Wer die App mit einem eigenen Schlüssel baut, setzt `APP_UPDATE_REPO` leer (oder auf den eigenen Fork): Handys und Uhren nehmen Updates nur mit demselben Schlüssel an.

## Sicherheit

- Es gibt keine offene Registrierung. Neue Konten kommen von einem Admin oder über einen Einladungslink.
- Passwörter liegen nur als Hash vor, Anmeldeversuche sind pro Adresse begrenzt.
- Ein zweiter Faktor ist pro Konto einschaltbar, für Admins eines öffentlich erreichbaren Servers empfehlenswert.
- Rechte prüft nur der Server. Ein Gerät bekommt nur, was sein Nutzer sehen darf.
- Host und Docker aktuell halten und die monatlichen Neubauten des Images einspielen.
- Backups enthalten Anmeldungen: so sorgfältig aufbewahren wie den Server selbst.
