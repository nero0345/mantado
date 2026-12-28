<p align="center">
  <img src="docs/brand/mantado-app-icon.svg" width="96" alt="Mantado-Symbol">
</p>

<h1 align="center">Mantado</h1>

<p align="center">
  <b>Teilen. Erinnern. Abhaken.</b><br>
  Selbst gehostete Aufgaben-App, für dich allein oder gemeinsam mit anderen.<br>
  Eigener Server, eigene Daten, funktioniert auch offline.
</p>

<p align="center">
  <a href="README.md">English</a> · <b>Deutsch</b>
</p>

Mantado sammelt, was zu tun ist, ob zu Hause, in der WG oder im Verein: wer den Müll rausbringt, was im Kühlschrank fehlt, wann das Auto zum TÜV muss. Jeder hat ein eigenes Konto, sieht seine Aufgaben und die Projekte, die er mit anderen teilt, und wird auf dem Gerät erinnert, das er gerade benutzt.

Mantado läuft auf dem eigenen Server. Ein NAS, ein Raspberry Pi, ein kleiner VPS oder ein Proxmox-Container reicht. Es gibt kein Cloud-Konto, keine Werbung und kein Tracking. Alle Apps funktionieren offline und holen nach, sobald der Server wieder erreichbar ist. Die Android-App lässt sich auch ganz ohne Server nutzen.

Die Oberfläche gibt es auf Deutsch und Englisch.

<p align="center">
  <a href="docs/promo/mantado-de.mp4"><img src="docs/promo/mantado-de.webp" width="300" alt="Kurzer Clip: überall Zettel, Mantado räumt sie in eine Liste auf Handy, Uhr, Web und Linux"></a><br>
  <sub><a href="docs/promo/mantado-de.mp4">Mit Ton ansehen</a></sub>
</p>

<p align="center">
  <img src="docs/screenshots/de-hero.png" width="900" alt="Mantado im Browser und am Handy: Startseite mit Überfälligem, heute und morgen">
</p>

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/de-kanban.png" alt="Projekt als Kanban-Board"></td>
    <td width="33%"><img src="docs/screenshots/de-calendar.png" alt="Kalenderwoche"></td>
    <td width="17%"><img src="docs/screenshots/de-phone-start.png" alt="Startseite am Handy, dunkel"></td>
    <td width="17%"><img src="docs/screenshots/de-phone-shopping.png" alt="Einkaufsliste am Handy"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/de-watch.png" width="90%" alt="Wear-OS-Uhr: Liste für heute"></td>
    <td colspan="2" align="center"><img src="docs/screenshots/de-phone-widgets.png" alt="Widgets auf dem Android-Startbildschirm: Heute-Liste und offene Aufgaben"></td>
  </tr>
</table>

## Was Mantado kann

- Aufgaben mit Unteraufgaben, Notiz, Datum und Uhrzeit, Labels, Kommentaren und Anhängen
- Projekte, privat oder mit ausgewählten Personen geteilt, als Liste oder Kanban-Board, mit einem Archiv für fertige
- Einkaufslisten: Eintrag um Eintrag tippen, mit Vorschlägen aus früheren Einkäufen, mit einem Tipp abhaken
- Inbox für schnell Notiertes, Startseite „Heute / Morgen“ und Kalender
- Hinweis, wenn eine neue Aufgabe schon offen ist, auch bei anderer Schreibweise
- Wiederkehrende Aufgaben (täglich, wöchentlich an bestimmten Tagen, monatlich, jährlich, ab Fälligkeit oder ab Erledigung gezählt), auf Wunsch reihum, mit Terminen zum Überspringen
- Vorlagen für alles, was immer gleich abläuft, mit Terminen im richtigen Abstand
- Erinnerungen mit Standardwerten pro Person, Ruhezeiten und Wochentagen, auf Wunsch so lange, bis es erledigt ist
- Verschieben mit Zähler, damit man sieht, was immer wieder liegen bleibt, und ein Wochenrückblick ohne Rangliste
- Gelöschtes 30 Tage lang zurückholen
- Aufgaben an andere vergeben, mit der Ansicht „Meine / Delegiert“
- Personen in Kommentaren mit @ erwähnen
- Einladungslinks statt offener Registrierung
- Zehn Farbschemata, hell und dunkel
- Auf Android zusätzlich: Widgets, Kachel in den Schnelleinstellungen, Teilen an Mantado, Spracheingabe, App-Sperre
- Wear-OS-App: heutige Aufgaben abhaken, neue diktieren, Kachel fürs Zifferblatt

## Plattformen

| Plattform | Was es ist | Braucht einen Server |
| --- | --- | --- |
| Browser (PWA) | Die vollständige App, installierbar, über HTTPS auch offline | ja |
| Android ab 10 | Eigene App mit lokalen Erinnerungen, Widget und Teilen | nein, optional |
| Wear OS ab 3 | Begleiter der Android-App, spricht nur mit dem Handy | nein (nutzt das Handy) |
| Linux (.deb) | Die Web-App im eigenen Fenster, mit Symbol in der Leiste, Autostart und Desktop-Meldungen | ja |

iPhone und iPad nutzen die Browser-Version, die man zum Home-Bildschirm hinzufügt.

## Schnellstart

Gebraucht wird ein Rechner mit Docker und dem Compose-Plugin.

```bash
mkdir mantado && cd mantado
```

```bash
curl -fsSLo compose.yml https://raw.githubusercontent.com/nero0345/mantado/master/deploy/portainer-stack.yml
```

```bash
curl -fsSLo .env https://raw.githubusercontent.com/nero0345/mantado/master/.env.example
```

In der `.env` mindestens `ADMIN_USERNAME`, `ADMIN_PASSWORD` (mindestens 10 Zeichen) und `PUBLIC_URL` setzen. Dann:

```bash
docker compose up -d
```

Mantado läuft jetzt auf Port 3000. Im Browser öffnen und mit dem Admin-Konto anmelden. Für die Nutzung außerhalb des Heimnetzes gehört ein Reverse Proxy mit HTTPS davor. Die [Anleitung zur Installation](docs/de/server-installation.md) geht das Schritt für Schritt durch.

## Anleitungen

**Server betreiben**
- [Installation und Einrichtung](docs/de/server-installation.md) (Docker, Portainer, Reverse Proxy, HTTPS)
- [Betrieb](docs/de/server-betrieb.md) (Einstellungen, Updates, Backup und Wiederherstellen, Logs)

**Apps nutzen**
- [Browser und iPhone](docs/de/browser.md)
- [Android](docs/de/android.md)
- [Wear-OS-Uhr](docs/de/uhr.md)
- [Linux](docs/de/linux.md)
- [Android ohne Server](docs/de/ohne-server.md)
- [Home Assistant und andere Programme](docs/de/home-assistant.md)

**Hilfe**
- [Häufige Fragen und Probleme](docs/de/hilfe.md)
- [Sicherheitslücken melden](SECURITY.md#deutsch)

**Entwicklung**
- [Mitmachen](CONTRIBUTING.md#deutsch)
- [Bauen](docs/ENTWICKLUNG.md). Konzept, alle Entscheidungen mit Begründung und das Designkonzept liegen ebenfalls in [docs/](docs/).

## So funktioniert es

Der Server ist ein einzelner Docker-Container (Node.js, Fastify, SQLite). Er speichert alles in einem Daten-Volume und liefert auch die Web-App aus. Jedes Gerät hat eine vollständige lokale Kopie dessen, was sein Nutzer sehen darf, und gleicht Änderungen in beide Richtungen ab. Konflikte löst der Server pro Feld: Ändern zwei Personen verschiedene Teile derselben Aufgabe, überschreiben sie sich nicht gegenseitig. Rechte prüft nur der Server.

Benachrichtigungen im Browser laufen über Web Push und brauchen keinen zusätzlichen Dienst, der Inhalt ist Ende-zu-Ende verschlüsselt. Die Android- und die Linux-App planen Erinnerungen selbst und holen Hinweise auf Änderungen beim Abgleich ab. Sie brauchen also gar keinen Push-Dienst.

## Stand

Mantado ist täglich im Einsatz und wird aktiv weiterentwickelt. Fertige Pakete für Android, die Uhr und Linux liegen auf der Seite [Releases](https://github.com/nero0345/mantado/releases), was sich geändert hat, steht im [CHANGELOG](CHANGELOG.md). Wer lieber selbst baut, findet alles in [docs/ENTWICKLUNG.md](docs/ENTWICKLUNG.md).

## Lizenz

Mantado ist freie Software unter der [GNU Affero General Public License v3.0](LICENSE) oder einer späteren Version. Du darfst es nutzen, ändern und weitergeben. Wer eine geänderte Fassung als Dienst für andere betreibt, muss ihnen den Quellcode dazu anbieten.

Die Uhr-Verbindung der Android-App nutzt die Google-Play-Dienste, die keine freie Software sind. In [NOTICE](NOTICE) steht eine Zusatzerlaubnis, damit die App trotzdem zusammen mit ihnen weitergegeben werden darf.
