# Linux-App

[English](../en/linux.md) · [Zur Übersicht](../../README.de.md)

Die Linux-App ist die Web-App in einem eigenen Fenster, mit denselben Funktionen und Daten wie im Browser, auch offline. Sie braucht einen Mantado-Server.

Was sie gegenüber dem Browser mitbringt:

- **Läuft im Hintergrund:** Schließen des Fensters beendet die App nicht, sie bleibt mit einem Symbol in der Leiste. „Beenden“ steht im Menü des Symbols.
- **Autostart:** Beim ersten Start trägt sie sich in den Autostart ein und startet danach ohne Fenster. Abschalten lässt sich das unter Einstellungen → Benachrichtigungen → Programmstart.
- **Desktop-Benachrichtigungen:** über das Benachrichtigungssystem des Desktops, Erinnerungen mit „Erledigt“ und „Morgen“. Erinnerungen plant die App selbst, Änderungen anderer holt sie nach jedem Abgleich ab, wie die Android-App. Ist die App beendet, kommen sie beim nächsten Start.

## Installieren

Das Paket ist für 64-Bit-x86-Systeme (Debian, Ubuntu, Linux Mint und Verwandte). Am einfachsten geht es über die Paketquelle von Mantado: Dann kommen Updates der App mit den übrigen Systemupdates. Einmalig den Signaturschlüssel und die Quelle eintragen, dann installieren:

```bash
sudo install -d -m 0755 /etc/apt/keyrings
```

```bash
wget -qO- https://nero0345.github.io/mantado/apt/mantado.gpg | sudo tee /etc/apt/keyrings/mantado.gpg > /dev/null
```

```bash
printf '%s\n' 'Types: deb' 'URIs: https://nero0345.github.io/mantado/apt' 'Suites: stable' 'Components: main' 'Architectures: amd64' 'Signed-By: /etc/apt/keyrings/mantado.gpg' | sudo tee /etc/apt/sources.list.d/mantado.sources > /dev/null
```

```bash
sudo apt update && sudo apt install mantado
```

Mantado steht danach im Startmenü unter Büro.

**Ohne Paketquelle:** das `.deb` von der Seite [Releases](https://github.com/nero0345/mantado/releases) herunterladen (oder [selbst bauen](../ENTWICKLUNG.md#linux-app)) und mit `sudo apt install ./Mantado_1.0.0_amd64.deb` installieren, mit dem Dateinamen der heruntergeladenen Version.

Beim ersten Start fragt die App nach der Adresse des Servers, zum Beispiel `https://mantado.example.org`, dann nach Benutzername und Passwort.

**Symbol in der Leiste unter GNOME:** Ubuntu zeigt solche Symbole von Haus aus. Reines GNOME (etwa unter Debian oder Fedora) braucht dafür die Erweiterung „AppIndicator and KStatusNotifierItem Support“. Ohne das Symbol lässt sich das Fenster weiter über das Startmenü öffnen.

## Aktualisieren

Mit der Paketquelle kommen neue Versionen mit den normalen Systemupdates: über die Aktualisierungsverwaltung von Linux Mint, die Softwareaktualisierung von Ubuntu oder `sudo apt update && sudo apt upgrade`. Die neue Version läuft, sobald Mantado neu gestartet ist („Beenden“ im Menü des Leistensymbols und wieder starten, oder ab- und wieder anmelden). Daten und Anmeldung bleiben.

Ganz automatisch: Unter Linux Mint in der Aktualisierungsverwaltung unter Bearbeiten → Einstellungen → Automatisierung die automatischen Updates einschalten. Ubuntu installiert von sich aus nur Sicherheitsupdates; diese Zeile nimmt Mantado dazu:

```bash
echo 'Unattended-Upgrade::Origins-Pattern { "origin=Mantado"; };' | sudo tee /etc/apt/apt.conf.d/51mantado > /dev/null
```

Ohne Paketquelle das neuere `.deb` genauso installieren wie das erste.

## Entfernen

Vorher den Autostart in den Einstellungen abschalten (oder `~/.config/autostart/Mantado.desktop` löschen), dann:

```bash
sudo apt remove mantado
```

Die Paketquelle entfernt man so:

```bash
sudo rm -f /etc/apt/sources.list.d/mantado.sources /etc/apt/keyrings/mantado.gpg /etc/apt/apt.conf.d/51mantado
```
