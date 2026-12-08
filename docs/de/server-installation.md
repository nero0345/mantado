# Server installieren

[English](../en/server-install.md) · [Zur Übersicht](../../README.de.md)

Der Mantado-Server ist ein einzelner Docker-Container. Darin stecken die API, die Datenbank (SQLite) und die Web-App. Alle Daten liegen in einem Volume.

## Was gebraucht wird

- Ein Linux-Rechner, der dauerhaft läuft, mit Docker und dem Compose-Plugin. Die [Installationsanleitung von Docker](https://docs.docker.com/engine/install/) deckt die üblichen Distributionen ab. Ein Proxmox-LXC mit Docker oder ein NAS mit Docker-Unterstützung geht auch.
- Wenig Rechenleistung und Speicher. Plattenplatz braucht es vor allem für Anhänge (Standardgrenze 10 GB).
- Für die Nutzung von unterwegs: eine Domain und ein Reverse Proxy mit HTTPS. Ohne HTTPS läuft die Web-App, lässt sich aber nicht installieren, funktioniert nicht offline und bekommt keine Benachrichtigungen.

Das fertige Image gibt es für `amd64` (x86-64) und `arm64`, also auch für einen Raspberry Pi 4 oder 5 mit 64-Bit-System. Docker wählt die passende Variante selbst. Auf dem Pi ist es bisher nur unter Emulation gestartet, nicht auf echter Hardware.

## Weg A: fertiges Image mit Docker Compose

Ordner anlegen und die beiden Dateien holen:

```bash
mkdir mantado && cd mantado
```

```bash
curl -fsSLo compose.yml https://raw.githubusercontent.com/nero0345/mantado/master/deploy/portainer-stack.yml
```

```bash
curl -fsSLo .env https://raw.githubusercontent.com/nero0345/mantado/master/.env.example
```

Die `.env` anpassen. Für den ersten Start sind diese Werte wichtig:

| Variable | Wert |
| --- | --- |
| `ADMIN_USERNAME` | dein Benutzername (2 bis 32 Zeichen: Buchstaben, Ziffern, `.` `_` `-`) |
| `ADMIN_PASSWORD` | ein langes Passwort, mindestens 10 Zeichen |
| `ADMIN_DISPLAY_NAME` | der Name, den die anderen sehen, z. B. `Alex` |
| `PUBLIC_URL` | die Adresse, unter der Mantado erreichbar sein soll, z. B. `https://mantado.example.org` |
| `TZ` | Zeitzone des Haushalts, z. B. `Europe/Berlin` |

Alles andere kann bleiben, wie es ist. Unter [Betrieb](server-betrieb.md#einstellungen) ist jede Einstellung erklärt. Starten:

```bash
docker compose up -d
```

Der Container heißt `mantado`, sein Daten-Volume `mantado-daten`.

## Weg B: Portainer

In Portainer unter Stacks → Add stack:

| Feld | Eintrag |
| --- | --- |
| Name | `mantado` |
| Build method | Repository |
| Repository URL | `https://github.com/nero0345/mantado` |
| Repository reference | `refs/heads/master` |
| Compose path | `deploy/portainer-stack.yml` |
| GitOps updates | aus (siehe [Updates](server-betrieb.md#updates)) |

Unter „Environment variables“ die Variablen aus der Tabelle oben eintragen, dann „Deploy the stack“. Fehlt `PUBLIC_URL`, bricht Portainer mit „Bitte PUBLIC_URL setzen“ ab.

Statt aus dem Repository kann man den Inhalt von `deploy/portainer-stack.yml` auch in den Web-Editor kopieren.

## Weg C: Image selbst bauen

```bash
git clone https://github.com/nero0345/mantado.git && cd mantado
```

```bash
cp .env.example .env
```

Die `.env` wie bei Weg A anpassen, dann bauen und starten:

```bash
docker compose up -d --build
```

Das nimmt die `docker-compose.yml` im Projektordner. Sie übernimmt alle Einstellungen aus `deploy/portainer-stack.yml` und baut nur das Image selbst. Container (`mantado`) und Volume (`mantado-daten`) heißen deshalb wie bei Weg A.

## Erster Start

Beim ersten Start legt der Server die Datenbank an und erstellt das Admin-Konto aus `ADMIN_USERNAME` und `ADMIN_PASSWORD`. Prüfen, ob er läuft:

```bash
docker compose ps
```

Nach etwa 15 Sekunden sollte der Container `healthy` sein. Im Log stehen die Migrationen und das neue Konto:

```bash
docker compose logs -f
```

Steht dort `no users yet: set ADMIN_USERNAME and ADMIN_PASSWORD`, fehlten die Variablen. Dann setzen und den Container mit `docker compose up -d` neu starten.

`http://<server-ip>:3000` öffnen und anmelden. Die Admin-Variablen gelten nur, solange die Datenbank keine Nutzer hat. Das Passwort kann nach dem ersten Login also wieder aus der `.env` raus.

## Reverse Proxy und HTTPS

Jeder Reverse Proxy geht (Caddy, Traefik, nginx, Nginx Proxy Manager). Darauf kommt es an:

- Das Upload-Limit des Proxys muss mindestens `MAX_ATTACHMENT_MB` betragen (Standard 25 MB), sonst scheitern größere Anhänge mit Fehler 413.
- `/api/v1/events` ist ein Server-Sent-Events-Stream. Er darf nicht gepuffert werden, und das Lese-Timeout muss über 25 Sekunden liegen, weil der Server in diesem Abstand ein Lebenszeichen schickt. nginx beachtet den Header `X-Accel-Buffering: no`, den der Server mitschickt, und sein Standard-Timeout von 60 Sekunden reicht.
- `TRUST_PROXY=true` lassen. Der Server übernimmt die Client-Adresse aus `X-Forwarded-For` dann nur von Proxys mit privater Adresse (gleicher Host, Docker-Netz, Heimnetz). Das braucht die Sperre gegen zu viele Anmeldeversuche.
- Läuft der Proxy auf demselben Host, `MANTADO_BIND=127.0.0.1` setzen. Dann ist Mantado nur noch über den Proxy erreichbar.

### Caddy

Caddy holt das Zertifikat selbst und puffert Event-Streams nicht:

```text
mantado.example.org {
    reverse_proxy 127.0.0.1:3000
}
```

### Nginx Proxy Manager

Hosts → Proxy Hosts → Add Proxy Host:

| Reiter | Einstellung |
| --- | --- |
| Details | deine Domain, Scheme `http`, Forward Hostname: IP des Docker-Hosts (oder `mantado`, wenn beide Container im selben Docker-Netz hängen), Forward Port `3000`, „Block Common Exploits“ an |
| SSL | Let's-Encrypt-Zertifikat anfordern, „Force SSL“ und „HTTP/2 Support“ an |
| Advanced | `client_max_body_size 30m;` |

Der Wert unter „Advanced“ liegt etwas über den 25 MB für Anhänge, weil ein Upload neben der Datei ein paar Bytes Formular mitbringt. „Websockets Support“ braucht Mantado nicht.

## Prüfen, ob alles läuft

1. Die HTTPS-Adresse öffnen und mit dem Admin-Konto anmelden.
2. Einstellungen → Benachrichtigungen einschalten und eine Testnachricht schicken.
3. Eine Aufgabe mit einem Anhang von einigen MB anlegen, um das Upload-Limit zu prüfen.
4. Auf einem zweiten Gerät oder in einem zweiten Browser anmelden und prüfen, ob eine Änderung dort ohne Neuladen ankommt.

## Weitere Personen

Eine offene Registrierung gibt es nicht. Unter Einstellungen legt ein Admin entweder direkt Konten an oder erzeugt einen Einladungslink. Ein Link gilt 72 Stunden und ergibt ein Konto; für mehrere Personen erzeugt man mehrere Links. Offene Einladungen stehen unter „Einladen“ und lassen sich dort zurückziehen.

Das erste Konto ist immer Admin. Admins können weitere Admins ernennen, Passwörter neu setzen und Konten deaktivieren. Vergisst der einzige Admin sein Passwort, hilft `mantado-admin` auf dem Server, siehe [Betrieb](server-betrieb.md#admin-passwort-vergessen).

Weiter geht es mit dem [Betrieb](server-betrieb.md) (Backup und Updates) und dann mit den Apps: [Browser](browser.md), [Android](android.md), [Uhr](uhr.md), [Linux](linux.md).
