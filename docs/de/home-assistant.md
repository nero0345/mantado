# Home Assistant und andere Programme

[English](../en/home-assistant.md) · [Zur Übersicht](../../README.de.md)

Mit einem Zugangsschlüssel kann ein anderes Programm in deinem Namen Aufgaben, Projekte und Labels lesen, anlegen, ändern und löschen. An Konten, Geräte und die Verwaltung kommt es damit nicht.

## Schlüssel anlegen

Unter Einstellungen → Zugangsschlüssel (Web, Linux und Android) einen Namen und das eigene Passwort eingeben. Mit „Nur lesen“ kann der Schlüssel nichts anlegen, ändern oder löschen; für eine reine Anzeige reicht das. Der Schlüssel wird nur einmal angezeigt. Dort lässt er sich auch widerrufen; das Programm hat danach sofort keinen Zugang mehr. Wer sein Passwort ändert, macht alle seine Schlüssel ungültig.

Der Schlüssel sieht, was du siehst, auch geteilte Projekte. Sollen Aufgaben nicht unter deinem Namen entstehen, legt ein Admin dafür ein eigenes Konto an und teilt die Projekte mit ihm.

## Home Assistant

In die `secrets.yaml`, mit dem Wort `Bearer` davor:

```yaml
mantado_auth: Bearer DEIN_SCHLÜSSEL
```

In die `configuration.yaml`. Gibt es dort schon `rest_command:` oder `sensor:`, kommen die Einträge darunter dazu:

```yaml
rest_command:
  mantado_new_task:
    url: https://mantado.example.org/api/v1/tasks
    method: post
    content_type: application/json
    headers:
      Authorization: !secret mantado_auth
    payload: >-
      {{ {"title": title, "due_date": due | default(none)} | to_json }}

sensor:
  - platform: rest
    name: Mantado offen heute
    unique_id: mantado_open_today
    resource_template: >-
      https://mantado.example.org/api/v1/tasks?include_done=false&due_to={{ now().date() }}
    headers:
      Authorization: !secret mantado_auth
    value_template: "{{ value_json | count }}"
    state_class: measurement
    scan_interval: 300
```

Wer nur die Zahl anzeigen will, lässt `rest_command` weg und nimmt einen Schlüssel, der nur lesen darf.

Danach die Konfiguration prüfen und Home Assistant neu starten. Der Sensor zählt alle sichtbaren offenen Aufgaben, die heute fällig oder überfällig sind. Soll eine Automation eine Aufgabe anlegen, etwa wenn die Waschmaschine fertig ist, sieht die Aktion so aus:

```yaml
action: rest_command.mantado_new_task
data:
  title: Wäsche aufhängen
  due: "{{ now().date() }}"
```

Ohne `due` landet die Aufgabe in der Inbox.

## Andere Programme

Die Schnittstelle liegt unter `https://mantado.example.org/api/v1`. Jede Anfrage braucht die Kopfzeile `Authorization: Bearer DEIN_SCHLÜSSEL`. Zum Ausprobieren:

```bash
curl -H "Authorization: Bearer DEIN_SCHLÜSSEL" "https://mantado.example.org/api/v1/tasks?include_done=false"
```

Erreichbar sind `GET /me` und alles unter `/tasks`, `/topics` (Projekte) und `/labels`. Felder und Antworten beschreibt die [openapi.yaml](../../packages/api-spec/openapi.yaml).
