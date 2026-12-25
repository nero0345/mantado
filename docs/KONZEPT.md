# Mantado: Konzept der Aufgaben-App

21.11.2026

## Ziel und Rahmen

Mantado ist eine selbst gehostete Aufgaben-App für den Alltag, allein oder gemeinsam mit anderen: schnell Gedanken ablegen, Aufgaben mit Datum und Erinnerung planen, verschieben, zuweisen und abhaken. Umgesetzt wird sie mit Claude Code.

- **Nur Aufgaben zum Abhaken**, mit Unteraufgaben. Lange Notizen bleiben in Joplin.
- **Nutzer:** zunächst zwei (Ehepartner), später erweiterbar. Jeder legt sich einen Account an.
- **Clients:** Web-Oberfläche, Android-App, Linux-App, Wear-OS-App mit Diktat.
- **Offline-first:** alle Apps arbeiten ohne Internet und gleichen danach ab, ohne dass sich Änderungen gegenseitig überschreiben.
- **Hosting:** ein Docker-Container zu Hause (Portainer), erreichbar per HTTPS.
- **Keine Bezahlschranken:** alle Funktionen sind frei.
- **Sprachen:** Deutsch und Englisch. Jedes Gerät folgt seiner Systemsprache (Deutsch nur bei deutschem System, sonst Englisch), in den Einstellungen lässt sich die Sprache pro Gerät festlegen. Server-Meldungen kommen in der Sprache des empfangenden Geräts (D-115).
- **Vorerst nicht im Umfang:** lange Notizen, iOS, CalDAV-Synchronisation.

## Architektur und Tech-Stack

Alle Clients sprechen nur mit einem Container, die Uhr über das Handy. Web, Linux und Android halten ihre Daten lokal vor.

&#91;embedded content: Architektur · 4 Clients, 1 Container\]

Der Push-Dienst meldet Änderungen von außen an die Geräte, alles andere läuft über die API.

| Baustein | Technik (Vorschlag) | Grund |
| --- | --- | --- |
| Backend | TypeScript (Node, Fastify), SQLite | gleiche Sprache wie der Web-Client, die Konfliktlogik wird nur einmal geschrieben, für zwei Nutzer mehr als schnell genug |
| Web | React mit Vite als PWA, lokale Datenbank im Browser (IndexedDB) | offline-first auch im Browser, Bibliotheken für Kalender und Drag & Drop vorhanden |
| Linux | Tauri um den Web-Client | ressourcenschonend, gleiches Aussehen, kein zweiter Code |
| Android | Kotlin, Jetpack Compose, Room, Material 3 | beste Performance und natürliches Aussehen |
| Wear OS | Kotlin, Compose für Wear, Spracheingabe des Systems | Kachel und Diktat nativ |
| Push | ntfy oder UnifiedPush | ohne Google, Daten bleiben auf dem eigenen Server |

## Datenmodell

Kern ist die Aufgabe. Unteraufgaben sind eigene Datensätze mit Verweis auf die Hauptaufgabe, das macht den Sync einfach (siehe Sync).

**Aufgabe**

| Feld | Typ | Hinweis |
| --- | --- | --- |
| id | UUID | wird vom Client erzeugt, damit offline anlegbar |
| title | Text | Pflicht |
| description | Text | kurz, keine langen Notizen |
| topic\_id | Verweis | genau ein Topic, leer = Inbox |
| labels | n:m | beliebig viele |
| parent\_id | Verweis | gesetzt = Unteraufgabe, zunächst eine Ebene tief |
| due\_date | Datum | leer = ohne Datum |
| due\_time | Uhrzeit | leer = ganztägig |
| duration\_min | Zahl | optional, für den Kalenderblock |
| location | Text | freier Text |
| priority | Zahl 0–3 | keine, niedrig, mittel, hoch |
| status | Auswahl | open, in\_progress, done |
| done\_at | Zeitpunkt | wird beim Erledigen gesetzt |
| creator\_id | Verweis | wer die Aufgabe angelegt hat |
| assignee\_id | Verweis | wer sie erledigen soll |
| recurrence | Text | Wiederholungsregel, leer = einmalig (Phase 7, D-089) |
| postpone\_count | Zahl | wie oft das Datum verschoben wurde |
| sort\_key | Text | Reihenfolge per Drag & Drop (Fractional Index) |
| updated\_at | Zeitpunkt je Feld | Grundlage der Konfliktlösung |
| deleted\_at | Zeitpunkt | Löschmarkierung statt echtem Löschen |

**Weitere Objekte**

| Objekt | Wichtige Felder |
| --- | --- |
| User | id, Name, Passwort-Hash, Rolle (admin/user), Standard-Vorlauf für Erinnerungen |
| Topic | id, Name, Farbe, Eigentümer, geteilt ja/nein, Mitglieder, Einkaufsliste ja/nein (D-124) |
| Label | id, Name, Farbe |
| Reminder | id, task\_id, Vorlauf in Minuten oder fester Zeitpunkt, mehrere pro Aufgabe möglich |
| Attachment | id, task\_id, Dateiname, Typ, Größe, Prüfsumme, Speicherpfad |
| Comment | id, task\_id, Text (bis 2000 Zeichen), Autor, angelegt, bearbeitet (D-123) |
| Device | id, user\_id, Name, Plattform, Push-Adresse, Benachrichtigungen an/aus, Sprache |

## Rechte und Sichtbarkeit

Die Sichtbarkeit hängt am Topic. Private Topics sieht nur der Eigentümer, geteilte Topics sehen alle Mitglieder.

In der Oberfläche heißt ein Topic seit D-099 „Projekt“. Im Code, in der API und in diesem Konzept bleibt der Begriff `topic`.

| Topic-Art | Wer sieht die Aufgaben | Wer ändert |
| --- | --- | --- |
| Privat | Eigentümer, plus Zugewiesene für ihre eigenen Aufgaben | Eigentümer |
| Geteilt | alle Mitglieder | alle Mitglieder |

Regeln für Zuweisungen:

1. Weist du eine Aufgabe aus einem privaten Topic jemandem zu, sehen **beide** sie. Du bleibst Ersteller, die Aufgabe ist bei dir als "delegiert an X" markiert.
2. Beim Zugewiesenen landet sie in der Inbox und in der Heute-Ansicht, ohne dass er Zugriff auf dein ganzes Topic bekommt.
3. Der Zugewiesene darf Status, Datum, Uhrzeit, Unteraufgaben und Anhänge ändern. Titel ändern, Löschen und Neuzuweisen darf nur der Ersteller (Vorschlag).
4. Der Ersteller sieht, wann die Aufgabe erledigt wurde.
5. Jede Zuweisung und jede Änderung durch den anderen löst eine Benachrichtigung aus.

Sicherheit:

- Rechte werden **nur auf dem Server** geprüft. Der Sync liefert einem Client ausschließlich, was der Nutzer sehen darf.
- Der erste angelegte Nutzer ist Admin. Weitere Konten legt der Admin an oder lädt sie ein, es gibt keine offene Registrierung, weil der Server aus dem Internet erreichbar ist.
- Anmeldung pro Gerät mit eigenem Token. Ein verlorenes Gerät lässt sich in der Geräteliste sperren.

## Sync und Offline-First

Der Server ist die Wahrheit, jeder Client arbeitet mit einer lokalen Datenbank und gleicht über ein Änderungsprotokoll ab. Eine komplizierte CRDT-Technik ist bei zwei Nutzern nicht nötig.

- **Lokal zuerst:** jede Änderung landet sofort in der lokalen Datenbank und in einer Warteschlange (Outbox). Die App fühlt sich ohne Netz genauso schnell an.
- **IDs vom Client:** neue Aufgaben bekommen auf dem Gerät eine UUID, so ist Anlegen offline möglich.
- **Konfliktlösung pro Feld:** jedes Feld trägt einen eigenen Zeitstempel (Hybrid Logical Clock). Ändern zwei Geräte verschiedene Felder, bleiben beide Änderungen. Beim selben Feld gewinnt die jüngere.
- **Unteraufgaben getrennt:** jede ist ein eigener Datensatz, zwei Geräte können also verschiedene Unteraufgaben gleichzeitig abhaken.
- **Löschen als Markierung:** `deleted_at` wird gesetzt, endgültig entfernt wird nach 30 Tagen. So kann ein längere Zeit offline gewesenes Gerät nichts Gelöschtes wiederbeleben. Ausdrücklich zurückholen geht in dieser Zeit (D-216).
- **Abgleich:** der Client schickt seine Outbox und den letzten Cursor, der Server antwortet mit allem, was seitdem neu ist und was der Nutzer sehen darf. Ein Echtzeit-Hinweis (SSE) sagt offenen Clients, dass sie abgleichen sollen.
- **Wiederholungen ohne Doppelte:** die nächste Instanz einer Serie bekommt eine feste ID aus Serien-ID und Datum. Erledigen zwei Geräte dieselbe Aufgabe offline, entsteht trotzdem nur eine Folgeaufgabe.
- **Reihenfolge:** per Fractional Index, damit Verschieben nur einen Datensatz ändert.
- **Tests:** der Sync wird mit automatisierten Szenarien geprüft (zwei simulierte Clients, offline Änderungen, gleichzeitiges Bearbeiten, Löschen gegen Ändern).
- **Ohne Server (Android):** die App lässt sich beim Start auch „Ohne Server nutzen“. Dann gibt es nur ein lokales Konto mit einem Namen, kein Passwort und keinen Abgleich; Erinnerungen, Schnellansicht und Uhr laufen wie gewohnt, Anhänge bleiben auf dem Handy. Eine Sicherung als ZIP-Datei lässt sich speichern und auf einem anderen Handy wieder einlesen. Über „Mit Server verbinden“ wandert später alles in ein Server-Konto (D-113).

## Ansichten

Die Startseite zeigt Heute und Morgen, alles andere ist ein Wechsel entfernt. Auf allen Clients gelten dieselben Ansichten, die Uhr zeigt eine verkürzte Form.

| Ansicht | Inhalt | Hinweise |
| --- | --- | --- |
| Start | Heute und Morgen nebeneinander (auf dem Handy untereinander) | Überfälliges oben, ganztägige Aufgaben vor denen mit Uhrzeit, Schnell-Erfassung am unteren Rand |
| Inbox | ~~alle Aufgaben ohne Topic~~ geändert (D-100): Schnellfilter der Seite „Aufgaben“, offen ohne Topic und ohne Datum | schnelles Abladen von Gedanken, Einsortieren per Tippen oder Ziehen in ein Topic; die Seite „Aufgaben“ findet außerdem alle anderen Aufgaben per Suche und Filter |
| Kalender | Tag, 7 Tage ab heute (D-101), Woche, 3 Wochen (statt Monat, D-093) | ~~ganztägige Aufgaben als Leiste oben, Aufgaben mit Uhrzeit als Blöcke~~ geändert (D-093): Tag als Liste, sonst Wochenraster ohne Stunden mit allen Aufgaben eines Tages; die Uhrzeit ist ein Vorschlag |
| Topic-Liste | alle Aufgaben eines Topics | Sortierung manuell, nach Datum oder Priorität, Filter nach Label und Zuständigem |
| Kanban | Karten eines Topics in Spalten | Spalten = Status (Offen, In Arbeit, Erledigt), Karte ziehen ändert den Status, Filter auf "mir zugewiesen" |
| Aufgabendetail | alle Felder | Unteraufgaben als Checkliste, Anhänge, Kommentare (D-123), Verschiebe-Zähler |
| Einkaufsliste | ein Topic im Einkaufsmodus (D-124) | Eingabezeile oben, ein Tipp hakt ab, Erledigte rutschen nach unten und lassen sich gesammelt entfernen |

Verschieben:

- Jede überfällige oder anstehende Aufgabe lässt sich mit einem Tipp auf morgen, nächste Woche oder ein gewähltes Datum setzen.
- Der Verschiebe-Zähler steigt dabei, so erkennst du Aufgaben, die du immer wieder vor dir herschiebst.

Android zusätzlich:

- Teilen aus anderen Apps legt eine Aufgabe in der Inbox an, auch mit Fotos und Dateien (D-120)
- Verknüpfungen am App-Symbol und Kachel „Neue Aufgabe“ in den Schnelleinstellungen (D-121)
- Widget „Heute“ für den Startbildschirm (D-122)
- Aufgaben sprechen: Kurzbefehl und Widget-Knopf „Aufgabe sprechen“, Mikrofon in der Schnellerfassung und auf Einkaufslisten (D-128). Gemini oder der Google Assistant können Mantado nicht ansteuern.

Wear OS:

- Liste "Heute" zum Abhaken
- Neue Aufgabe per **Diktat**, sie landet in der Inbox
- Kachel mit den heutigen Aufgaben

## Benachrichtigungen

Erinnerungen kommen auf Android, Uhr, Linux und im Browser. Sie werden lokal auf dem Gerät geplant, damit sie auch ohne Netz zuverlässig kommen.

| Ereignis | Wie |
| --- | --- |
| Erinnerung an eine Aufgabe | lokal am Gerät geplant, mehrere pro Aufgabe möglich |
| Aufgabe zugewiesen, von anderen geändert oder erledigt | Push vom Server (ntfy bzw. UnifiedPush, im Browser Web Push) |
| Aufgabe erledigt oder verschoben | Meldung verschwindet auf allen anderen Geräten |
| Neuer Kommentar | an Zuständige, Ersteller und frühere Kommentierende, nicht an den Schreibenden (D-123) |

Einstellungen:

- **Vorlauf:** Standard pro Nutzer (z. B. 15 Minuten vorher), pro Aufgabe überschreibbar, auch mehrere Zeitpunkte.
- **Pro Gerät** lässt sich Benachrichtigen an- und ausschalten, optional mit Ruhezeiten (z. B. Linux nur werktags).
- **Aktionen direkt in der Meldung:** Erledigt, Auf morgen verschieben.
- **Android:** Bei Erinnerungen zusätzlich „1 Std. später“ (Schlummern). Ein Tipp auf die Meldung öffnet eine Schnellansicht über der aktuellen App mit allen offenen Erinnerungen: abhaken, verschieben, schlummern oder in die Details springen (D-111).
- **Browser und Linux-App:** Ein Klick auf die Meldung öffnet dieselbe Schnellansicht als Dialog in der App. Schlummern merkt sich dort der Server und schickt die Erinnerung nach einer Stunde an genau dieses Gerät (D-112).

Plattformdetails:

- **Uhr:** bekommt die Meldung über das Handy gespiegelt. Eigene Alarme plant sie nur, wenn das Handy nicht verbunden ist, damit nichts doppelt kommt.
- **Android:** exakte Alarme, Neuplanung nach einem Neustart des Geräts, Hinweis auf Akku-Optimierung beim ersten Start.
- **Linux:** die App läuft im Hintergrund (Autostart, Tray-Symbol). Ist sie beendet, greift der Server-Push als Auffangnetz.
- **Browser:** Web Push und Mikrofon-Zugriff brauchen HTTPS.

## Anhänge

An jede Aufgabe lassen sich Dateien hängen (Fotos, PDFs, Belege). Sie liegen auf dem Server, nicht in der Datenbank.

- **Speicherung:** Dateien im Daten-Volume des Containers, Metadaten (Name, Typ, Größe, Prüfsumme) in der Datenbank.
- **Grenzen:** maximale Dateigröße konfigurierbar, Vorschlag 25 MB. Das Limit muss auch im Reverse Proxy gesetzt sein.
- **Rechte:** wie die zugehörige Aufgabe. Wer die Aufgabe sieht, sieht ihre Anhänge.
- **Sicherheit:** Dateien werden nie ausgeführt oder als Seite angezeigt, sondern nur als Download mit festem Dateityp ausgeliefert. Bilder bekommen serverseitig eine Vorschau.
- **Offline:** die Metadaten synchronisieren sofort. Hinzugefügte Dateien warten in einer Upload-Warteschlange, bis wieder Netz da ist. Heruntergeladen werden Anhänge erst beim Öffnen, Fotos vom Handy werden vor dem Upload verkleinert (Vorschlag).
- **Wear OS:** zeigt nur, dass es Anhänge gibt, ohne sie zu laden.
- **Backup:** Datenbank und Anhänge-Ordner gehören zusammen in die Datensicherung.

## API und Deployment

Eine REST-API mit JSON unter `/api/v1`, beschrieben als OpenAPI-Schema. Alle Clients nutzen dieselbe Schnittstelle.

| Bereich | Endpunkte |
| --- | --- |
| Anmeldung | Login, Token erneuern, Abmelden, Geräte auflisten und sperren |
| Sync | ein Endpunkt zum Abgleichen (Outbox hoch, Änderungen runter), dazu ein Strom für Echtzeit-Hinweise (SSE) |
| Aufgaben, Topics, Labels | Lesen und Schreiben, für Einzelaktionen und Admin-Werkzeuge |
| Anhänge | Hochladen, Herunterladen, Vorschau |
| Nutzer | anlegen, einladen, Rolle setzen (nur Admin) |
| Push | Gerät für Benachrichtigungen registrieren |
| Apps | aktuelle Android-App mit Version und Download, ohne Anmeldung (D-125) |

Deployment:

- **Ein Container** mit Backend, der auch den Web-Client ausliefert, als `docker-compose.yml` zum Einspielen als Portainer-Stack.
- **Ein Volume** `/data` für Datenbank, Anhänge und die bereitgestellte Android-App. Ein zweiter Container für ntfy ist optional.
- **Sicherung** nachts per `deploy/backup.sh`, Zurückspielen mit `deploy/restore.sh`; danach gleichen alle Geräte neu ab (D-127).
- **Reverse Proxy mit HTTPS** davor. Für den Echtzeit-Strom muss das Puffern ausgeschaltet sein, das Upload-Limit muss zur Anhangsgröße passen.
- **Konfiguration** über Umgebungsvariablen (Geheimnisse, Anhangslimit, erster Admin).
- **Datenbank-Migrationen** laufen beim Start automatisch, ein Healthcheck meldet den Zustand.

**Adresse:** eine eigene (Sub-)Domain, zum Beispiel `mantado.example.org`. Der Name steckt nur in Anzeige und Adresse, die technische Projekt-ID bleibt neutral, damit ein späterer Namenswechsel leicht ist.

## Umsetzung in Phasen

Jede Phase endet mit etwas Benutzbarem. Anhänge, Kanban und Wiederholungen sind eingeplant, kommen aber nach dem ersten nutzbaren Stand. Felder dafür (status, recurrence, Attachment) sind im Datenmodell von Anfang an vorhanden.

1. **Phase 0, Grundlagen:** Monorepo (technischer Name family-tasks, App-Name Mantado), OpenAPI-Schema, kurzes Designkonzept (Farben, Schrift, Abstände, Komponenten), Docker-Gerüst.
2. **Phase 1, Backend und Web:** Anmeldung und Nutzer, Aufgaben mit Unteraufgaben, Topics, Labels, Inbox, Start-Ansicht, Rechte, Sync-Grundlage mit Tests.
3. **Phase 2, Zeit:** Kalender-Ansicht, Verschieben mit Zähler, Erinnerungen und Benachrichtigungen im Browser.
4. **Phase 3, Android:** Offline-first-App, lokale Erinnerungen, Push, Zuweisung.
5. **Phase 4, Anhänge und Kanban:** Upload mit Warteschlange, Kanban-Ansicht pro Topic.
6. **Phase 5, Wear OS:** Heute-Liste, Diktat in die Inbox, Kachel.
7. **Phase 6, Linux:** Tauri-App mit Tray-Symbol und Autostart.
8. **Phase 7, Wiederholungen:** Regeln, Folgeaufgaben mit fester ID.

Danach kamen Kommentare, Einkaufslisten, Teilen, Widget und Kachel, App-Updates über den eigenen Server, signierte APKs aus GitHub Actions und das Wiederherstellen aus dem Backup dazu (D-120 bis D-127).

## Offene Punkte

- [x] Unteraufgaben nur eine Ebene tief oder beliebig verschachtelt? Entschieden: eine Ebene (D-001)
- [x] Labels für alle gemeinsam oder pro Nutzer? Entschieden: gemeinsam (D-002)
- [x] Soll die Uhr nur mit dem Handy in der Nähe laufen oder auch eigenständig (WLAN, LTE)? Entschieden: nur über das Handy (D-080)
- [x] Dauer-Standard für Kalenderblöcke ohne Dauer und maximale Anhangsgröße bestätigen (30 Minuten, 25 MB). Entschieden: 25 MB; Kalenderblöcke gibt es seit D-093 nicht mehr (D-004)
- [x] Rechte des Zugewiesenen bestätigen (darf er auch den Titel ändern?) Entschieden: nein (D-005)
