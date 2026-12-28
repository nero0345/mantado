# Test auf echten Geräten

Was der Emulator und die automatischen Tests nicht abdecken. Am besten mit zwei Konten (zum Beispiel du und eine zweite Person) und zwei Geräten, damit Benachrichtigungen von „jemand anderem“ kommen. Abgehakte Punkte mit Datum versehen, Fehler mit Gerät und Android-Version notieren.

## Vorbereitung

- [x] Server auf dem neuen Stand (Portainer „Pull and redeploy“), Version in den Web-Einstellungen prüfen.
- [x] Android-App mit `deploy/publish-apk.sh` auf dem Server bereitgestellt ([Server betreiben](de/server-betrieb.md#android-app-zum-herunterladen-anbieten)).
- [x] Am Handy unter Einstellungen → Apps → Mantado → Akku „Nicht eingeschränkt“ gewählt.

## Web-Push

- [x] Browser am Handy geschlossen, zweites Konto ändert eine geteilte Aufgabe: Benachrichtigung kommt an.
- [x] Erinnerung zu einer Aufgabe mit Uhrzeit kommt bei geschlossenem Browser.
- [x] Antippen der Benachrichtigung öffnet die Aufgabe.
- [ ] Morgen-Zusammenfassung (D-164): Unter Einstellungen › Benachrichtigungen eine Uhrzeit in ein paar Minuten wählen. Bei geschlossenem Browser kommt „Heute: … Aufgaben“ mit den ersten drei und der Zahl der überfälligen. Liegt die Uhrzeit in der Ruhezeit, kommt nichts.

## Android-App

Installation und Updates:

- [x] In den Web-Einstellungen „Android-App herunterladen“, APK installieren (einmalig „Unbekannte Apps installieren“ für den Browser erlauben).
- [x] Neue Version bereitstellen (versionCode erhöht): Nach dem Öffnen der App zeigt „Mehr“ einen Punkt und die Karte „Neue Version … verfügbar“. Herunterladen und drüberinstallieren klappt, Daten und Anmeldung bleiben.
- [x] „Nach Updates suchen“ unter „Über Mantado“ meldet den aktuellen Stand.

Im Hintergrund:

- [ ] App geschlossen, Handy eine Stunde liegen lassen, zweites Konto weist eine Aufgabe zu: Benachrichtigung kommt (spätestens nach ein paar Minuten).
- [ ] Erinnerung kommt pünktlich, auch über Nacht (Doze).
- [x] „Erledigt“ in der Benachrichtigung hakt die Aufgabe ab, das Web zeigt es danach.

Teilen, Widget, Kachel, Verknüpfungen:

- [x] Aus dem Browser einen Link teilen → Mantado: Die Karte zeigt den Seitentitel, nach „Speichern“ steht die Aufgabe mit dem Link als Notiz im Eingang.
- [x] Ein Foto aus der Galerie teilen: Die Aufgabe hat das Foto als Anhang, auch im Web sichtbar.
- [x] Aus einer anderen App (Notizen, Messenger) Text teilen: mehrzeiliger Text wird Titel plus Notiz.
- [x] Widget „Heute“ auf den Startbildschirm legen: zeigt die heutigen und überfälligen Aufgaben, Abhaken im Widget wirkt sofort, Antippen öffnet die Aufgabe.
- [x] Widget aktualisiert sich nach einer Änderung am Web.
- [x] Beide Widgets wechseln sofort mit, wenn das Handy zwischen hell und dunkel umschaltet (Farbschema „Wie System“) und wenn in Mantado die Sprache geändert wird.
- [x] Widget „Offene Aufgaben“ (D-135, D-136): Zahl im Ring stimmt, der Ring füllt sich beim Abhaken, Überfälliges steht im roten Schildchen, nach dem letzten Abhaken gleitet der Manta durch den geschlossenen Ring. In 1×1, 2×1 und größer ansehen, auch im dunklen Modus und mit einem anderen Manta.
- [x] Hilfe (D-139): Mehr › Hilfe öffnet die Liste, die Suche findet „Akku“, ein Eintrag klappt auf. Das Fragezeichen bei den Benachrichtigungen zeigt die Ruhezeiten, „Mehr in der Hilfe“ springt dorthin. Im Web und in der Linux-App ebenso über die Seitenleiste.
- [ ] Einführung (D-137): Nach dem Neuinstallieren kommen vor der Anmeldung vier Seiten, „Überspringen“ und „Los geht's“ führen zur Anmeldung, nach einem Neustart kommt sie nicht wieder. Unter Mehr › „Einführung ansehen“ lässt sie sich wieder aufrufen.
- [ ] Schnelleinstellungen bearbeiten, Kachel „Neue Aufgabe“ hinzufügen: Antippen öffnet „Neue Aufgabe“, auch bei gesperrtem Handy (nach dem Entsperren).
- [x] Lange auf das App-Symbol drücken: „Neue Aufgabe“, „Aufgabe sprechen“ und „Heute“ erscheinen und funktionieren.
- [x] „Aufgabe sprechen“ (Kurzbefehl und Mikrofon im Widget): Gesagtes landet in der Inbox, der Hinweis „… in der Inbox gespeichert“ erscheint.
- [x] Mikrofon in der Schnellerfassung: Aufgabe wird mit dem gewählten Datum angelegt.
- [x] Auf der Einkaufsliste „Milch, Butter und Eier“ sagen: drei Einträge.

Kommentare und Einkaufsliste:

- [ ] Kommentar am Handy schreiben: Das zweite Konto bekommt „Name: „Text““ als Benachrichtigung, im Web steht der Kommentar.
- [x] Projekt als Einkaufsliste markieren, im Laden abhaken, zweites Gerät sieht es gleich.
- [ ] Offline (Flugmodus) abhaken und Einträge hinzufügen, wieder online: alles kommt an.

Neu in 0.10:

- [x] Start (D-160): Beim Öffnen erscheint der Manta auf Blau statt eines leeren Bildschirms, danach direkt die Startseite.
- [x] Neue Icons (D-173): Launcher-Symbol, Themed Icon (Android-Einstellung „Designsymbole“) und das Symbol in der Statusleiste sehen sauber aus.
- [ ] Schnelleingabe (D-162): „Zahnarzt morgen 10 Uhr #Haushalt !hoch“ zeigt Chips für Datum, Uhrzeit, Projekt und Priorität; gespeichert wird „Zahnarzt“ mit allem davon. Ein × lässt das Wort im Titel. Dasselbe per Mikrofon und per „Aufgabe sprechen“, dort ohne Chips.
- [x] Mehrfachauswahl (D-163): Langes Drücken auf eine Aufgabe wählt sie aus, weitere Antippen wählen mehr. Die Leiste ersetzt die untere Navigation; Erledigt, Datum, Projekt und Löschen wirken auf alle, „Rückgängig“ stellt sie wieder her. Zurück hebt die Auswahl auf.
- [ ] Morgen-Zusammenfassung (D-164): Uhrzeit wie im Web einstellen, App schließen. Die Nachricht kommt pünktlich, auch am nächsten Morgen nach einer Nacht im Doze, und nur einmal pro Gerät.
- [ ] Verlauf (D-165): In einem geteilten Projekt ändert das zweite Konto das Datum einer Aufgabe. Am Handy unter den Kommentaren „Verlauf“ aufklappen: „… hat das Datum auf … gelegt“. Im Flugmodus steht dort ein Hinweis.
- [x] Profilfoto (D-167): Im Web unter Einstellungen › Profil ein Handyfoto hochladen (gern ein großes, hochkantiges). Es erscheint zugeschnitten bei Kommentaren, an zugewiesenen Aufgaben und als Gesicht im Kopf geteilter Projekte, im Web und in der App, nach einem Neustart der App auch offline.
- [x] Projektsymbole (D-166, D-171): Ein Projekt bekommt im Web ein Symbol; die App zeigt es in Liste, Projekten und Details in der Projektfarbe. Im dunklen Modus bleiben dunkle Projektfarben gut sichtbar.
- [x] Details (D-169): Oben ein Streifen in der Projektfarbe, darunter Symbol und Projektname.
- [x] Widget „Offene Aufgaben“ (D-168): Eine überfällige Aufgabe abhaken: Der Ring zählt sie als geschafft, wie der Ring auf der Startseite im Web.

Neu nach 0.10.13:

- [ ] Zweiter Faktor (D-193): In den Einstellungen am Handy einschalten, der Knopf öffnet die Authenticator-App. Abmelden und neu anmelden: Die App fragt nach dem Code. Danach auch mit einem Wiederherstellungscode.
- [ ] Zugangsschlüssel (D-192) am Handy anlegen und widerrufen; als Admin zeigt „Backup“ den letzten Lauf.

## Neu mit D-201 bis D-213 (Handy)

- [ ] App-Sperre mit Fingerabdruck: Mehr › App-Sperre einschalten, eine Minute weg, wieder öffnen (D-205).
- [ ] „In Karten öffnen“ öffnet die Karten-App, ein Link im Kommentar den Browser (D-202).
- [ ] Erwähnung mit @: Die andere Person bekommt den Hinweis (D-204).
- [ ] Über Chrome installierte Web-App steht im Teilen-Menü (D-206).
- [ ] D-207: Notiz tippen und sofort zurückgehen, der Text ist gespeichert. Neuen Zugangsschlüssel anlegen und das Handy drehen, er bleibt sichtbar. Als Admin unter „Nutzer verwalten“ ein neues Passwort für ein Testkonto setzen. In der Linux-App die Android-App herunterladen, der Browser öffnet sich.
- [ ] Einkaufslisten-Widget: platzieren, Liste wählen, einen Eintrag abhaken, mit dem Plus einen dazutippen, mit langem Druck eine andere Liste wählen (D-213).
- [ ] Reihum: Müll mit zwei Personen anlegen und abhaken. Die andere Person hat die nächste Aufgabe und bekommt den Hinweis (D-208).

## Neu mit D-214 bis D-219 (Handy)

Der Server muss vorher aktualisiert sein.

- [ ] Eine Aufgabe löschen, „Rückgängig“ ablaufen lassen, unter Aufgaben › „Zuletzt gelöscht“ zurückholen (D-216).
- [ ] Eine Aufgabe als Vorlage speichern und unter Projekte › Vorlagen für einen anderen Tag starten, einmal auch im Flugmodus (D-217).
- [ ] Erinnerung mit „Wiederholen, bis erledigt: alle 10 Minuten“: Bei gesperrtem Handy meldet sie sich hörbar immer wieder und hört nach „Erledigt“ auf. Nach „1 Std. später“ bleibt es eine Stunde still (D-218).
- [ ] Wochenrückblick über das Balkensymbol auf „Heute“ (D-219).
- [ ] „Auto waschen“ anlegen, danach „Autowäsche“ eintippen und bestätigen: Mantado fragt nach. Einmal auch diktieren (D-220).

## Uhr (OnePlus Watch 3)

Beide APKs müssen mit demselben Release-Schlüssel signiert sein.

- [x] Uhr-App per `adb` installiert, Handy-App ist angemeldet: Die Uhr zeigt nach kurzer Zeit die Liste. (07.12.2026)
- [x] Abhaken auf der Uhr kommt am Handy und im Web an.
- [x] Selbst-Update (D-144): Server bietet eine neuere Uhr-App an. Uhr-App öffnen, die Karte „Uhr-App … ist vom Handy da“ erscheint; nach „Erlauben“ bzw. beim Schließen ist die neue Version installiert. Ein weiteres Update kommt später ohne Rückfrage. (08.12.2026)
- [x] Neue Aufgabe per Sprache und per Tastatur auf der Uhr.
- [x] Kachel auf der Uhr zeigt die nächsten Aufgaben.
- [ ] Komplikation „Mantado: offen heute“ auf einem Zifferblatt: Zahl bzw. Ring stimmt und ändert sich nach dem Abhaken auf Uhr oder Handy (D-136).
- [x] Komplikation „Mantado: Diktat“ startet das Diktat.
- [x] Diktat auf der Uhr: „Milch Komma Brot holen“ ergibt zwei Aufgaben, „Brot und Butter kaufen“ eine (D-146).
- [x] Kachel (D-145): Ring füllt sich beim Abhaken, Mikrofon startet das Diktat, bei allem erledigt erscheint der Manta.
- [x] Erinnerung erscheint auch auf der Uhr.
- [x] Projektsymbol (D-171): Neben dem Projektnamen steht das Symbol in der Projektfarbe (Handy-App ab 0.10).
- [x] Diktat mit Datum (D-162): „Arzt morgen 9 Uhr“ ergibt am Handy die Aufgabe „Arzt“ für morgen um 9:00.
- [x] Neues Uhr-Icon (D-173) in der App-Liste der Uhr.
- [ ] Diktat nach langer Pause (D-198): Nach dem Update zuerst einmal normal diktieren, damit Mantado die Aufnahme auf dieser Uhr kennenlernt. Dann die Uhr mehrere Stunden liegen lassen, Mantado öffnen und sofort aufs Mikrofon tippen. Das Diktat startet, oder nach fünf Sekunden Schwarz kommt ein zweiter Versuch und danach die Tastatur. Auch einmal länger als zehn Sekunden sprechen: Das Diktat wird nicht abgebrochen.

## Linux-App

- [ ] Benachrichtigungen kommen bei minimiertem Fenster.
- [ ] Kommentare und Einkaufsliste wie im Web.
- [ ] Strg K öffnet die Suche, die Tasten n, /, j, k, x, g und ? funktionieren (D-161).
- [ ] Mehrfachauswahl mit Strg-Klick und Umschalt-Klick wie im Web (D-163).

- [ ] Aufgabe im Kalender auf einen anderen Tag ziehen (D-195).

## Sicherung

- [ ] `backup.sh` neu holen und laufen lassen: Einstellungen › Backup zeigt den Zeitpunkt (D-191).
- [ ] Home Assistant nach [Anleitung](de/home-assistant.md) anbinden (D-192): Der Sensor zeigt die Zahl, die Aktion legt eine Aufgabe an.
- [ ] Auf dem Server `backup.sh` von Hand laufen lassen: Archiv entsteht, das Log nennt das richtige Volume.
- [ ] Optional auf einem Testsystem: `restore.sh` mit diesem Archiv, danach melden sich alle Geräte ohne Fehler und zeigen den Stand des Backups.
