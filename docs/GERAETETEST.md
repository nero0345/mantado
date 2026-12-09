# Test auf echten Geräten

Was der Emulator und die automatischen Tests nicht abdecken. Am besten mit zwei Konten (zum Beispiel du und eine zweite Person) und zwei Geräten, damit Benachrichtigungen von „jemand anderem“ kommen. Abgehakte Punkte mit Datum versehen, Fehler mit Gerät und Android-Version notieren.

## Vorbereitung

- [ ] Server auf dem neuen Stand (Portainer „Pull and redeploy“), Version in den Web-Einstellungen prüfen.
- [ ] Android-App mit `deploy/publish-apk.sh` auf dem Server bereitgestellt ([Server betreiben](de/server-betrieb.md#android-app-zum-herunterladen-anbieten)).
- [ ] Am Handy unter Einstellungen → Apps → Mantado → Akku „Nicht eingeschränkt“ gewählt.

## Web-Push

- [ ] Browser am Handy geschlossen, zweites Konto ändert eine geteilte Aufgabe: Benachrichtigung kommt an.
- [ ] Erinnerung zu einer Aufgabe mit Uhrzeit kommt bei geschlossenem Browser.
- [ ] Antippen der Benachrichtigung öffnet die Aufgabe.
- [ ] Morgen-Zusammenfassung (D-164): Unter Einstellungen › Benachrichtigungen eine Uhrzeit in ein paar Minuten wählen. Bei geschlossenem Browser kommt „Heute: … Aufgaben“ mit den ersten drei und der Zahl der überfälligen. Liegt die Uhrzeit in der Ruhezeit, kommt nichts.

## Android-App

Installation und Updates:

- [ ] In den Web-Einstellungen „Android-App herunterladen“, APK installieren (einmalig „Unbekannte Apps installieren“ für den Browser erlauben).
- [ ] Neue Version bereitstellen (versionCode erhöht): Nach dem Öffnen der App zeigt „Mehr“ einen Punkt und die Karte „Neue Version … verfügbar“. Herunterladen und drüberinstallieren klappt, Daten und Anmeldung bleiben.
- [ ] „Nach Updates suchen“ unter „Über Mantado“ meldet den aktuellen Stand.

Im Hintergrund:

- [ ] App geschlossen, Handy eine Stunde liegen lassen, zweites Konto weist eine Aufgabe zu: Benachrichtigung kommt (spätestens nach ein paar Minuten).
- [ ] Erinnerung kommt pünktlich, auch über Nacht (Doze).
- [ ] „Erledigt“ in der Benachrichtigung hakt die Aufgabe ab, das Web zeigt es danach.

Teilen, Widget, Kachel, Verknüpfungen:

- [ ] Aus dem Browser einen Link teilen → Mantado: Die Karte zeigt den Seitentitel, nach „Speichern“ steht die Aufgabe mit dem Link als Notiz im Eingang.
- [ ] Ein Foto aus der Galerie teilen: Die Aufgabe hat das Foto als Anhang, auch im Web sichtbar.
- [ ] Aus einer anderen App (Notizen, Messenger) Text teilen: mehrzeiliger Text wird Titel plus Notiz.
- [ ] Widget „Heute“ auf den Startbildschirm legen: zeigt die heutigen und überfälligen Aufgaben, Abhaken im Widget wirkt sofort, Antippen öffnet die Aufgabe.
- [ ] Widget aktualisiert sich nach einer Änderung am Web.
- [ ] Beide Widgets wechseln sofort mit, wenn das Handy zwischen hell und dunkel umschaltet (Farbschema „Wie System“) und wenn in Mantado die Sprache geändert wird.
- [ ] Widget „Offene Aufgaben“ (D-135, D-136): Zahl im Ring stimmt, der Ring füllt sich beim Abhaken, Überfälliges steht im roten Schildchen, nach dem letzten Abhaken gleitet der Manta durch den geschlossenen Ring. In 1×1, 2×1 und größer ansehen, auch im dunklen Modus und mit einem anderen Manta.
- [ ] Hilfe (D-139): Mehr › Hilfe öffnet die Liste, die Suche findet „Akku“, ein Eintrag klappt auf. Das Fragezeichen bei den Benachrichtigungen zeigt die Ruhezeiten, „Mehr in der Hilfe“ springt dorthin. Im Web und in der Linux-App ebenso über die Seitenleiste.
- [ ] Einführung (D-137): Nach dem Neuinstallieren kommen vor der Anmeldung vier Seiten, „Überspringen“ und „Los geht's“ führen zur Anmeldung, nach einem Neustart kommt sie nicht wieder. Unter Mehr › „Einführung ansehen“ lässt sie sich wieder aufrufen.
- [ ] Schnelleinstellungen bearbeiten, Kachel „Neue Aufgabe“ hinzufügen: Antippen öffnet „Neue Aufgabe“, auch bei gesperrtem Handy (nach dem Entsperren).
- [ ] Lange auf das App-Symbol drücken: „Neue Aufgabe“, „Aufgabe sprechen“ und „Heute“ erscheinen und funktionieren.
- [ ] „Aufgabe sprechen“ (Kurzbefehl und Mikrofon im Widget): Gesagtes landet in der Inbox, der Hinweis „… in der Inbox gespeichert“ erscheint.
- [ ] Mikrofon in der Schnellerfassung: Aufgabe wird mit dem gewählten Datum angelegt.
- [ ] Auf der Einkaufsliste „Milch, Butter und Eier“ sagen: drei Einträge.

Kommentare und Einkaufsliste:

- [ ] Kommentar am Handy schreiben: Das zweite Konto bekommt „Name: „Text““ als Benachrichtigung, im Web steht der Kommentar.
- [ ] Projekt als Einkaufsliste markieren, im Laden abhaken, zweites Gerät sieht es gleich.
- [ ] Offline (Flugmodus) abhaken und Einträge hinzufügen, wieder online: alles kommt an.

Neu in 0.10:

- [ ] Start (D-160): Beim Öffnen erscheint der Manta auf Blau statt eines leeren Bildschirms, danach direkt die Startseite.
- [ ] Neue Icons (D-173): Launcher-Symbol, Themed Icon (Android-Einstellung „Designsymbole“) und das Symbol in der Statusleiste sehen sauber aus.
- [ ] Schnelleingabe (D-162): „Zahnarzt morgen 10 Uhr #Haushalt !hoch“ zeigt Chips für Datum, Uhrzeit, Projekt und Priorität; gespeichert wird „Zahnarzt“ mit allem davon. Ein × lässt das Wort im Titel. Dasselbe per Mikrofon und per „Aufgabe sprechen“, dort ohne Chips.
- [ ] Mehrfachauswahl (D-163): Langes Drücken auf eine Aufgabe wählt sie aus, weitere Antippen wählen mehr. Die Leiste ersetzt die untere Navigation; Erledigt, Datum, Projekt und Löschen wirken auf alle, „Rückgängig“ stellt sie wieder her. Zurück hebt die Auswahl auf.
- [ ] Morgen-Zusammenfassung (D-164): Uhrzeit wie im Web einstellen, App schließen. Die Nachricht kommt pünktlich, auch am nächsten Morgen nach einer Nacht im Doze, und nur einmal pro Gerät.
- [ ] Verlauf (D-165): In einem geteilten Projekt ändert das zweite Konto das Datum einer Aufgabe. Am Handy unter den Kommentaren „Verlauf“ aufklappen: „… hat das Datum auf … gelegt“. Im Flugmodus steht dort ein Hinweis.
- [ ] Profilfoto (D-167): Im Web unter Einstellungen › Profil ein Handyfoto hochladen (gern ein großes, hochkantiges). Es erscheint zugeschnitten bei Kommentaren, an zugewiesenen Aufgaben und als Gesicht im Kopf geteilter Projekte, im Web und in der App, nach einem Neustart der App auch offline.
- [ ] Projektsymbole (D-166, D-171): Ein Projekt bekommt im Web ein Symbol; die App zeigt es in Liste, Projekten und Details in der Projektfarbe. Im dunklen Modus bleiben dunkle Projektfarben gut sichtbar.
- [ ] Details (D-169): Oben ein Streifen in der Projektfarbe, darunter Symbol und Projektname.
- [ ] Widget „Offene Aufgaben“ (D-168): Eine überfällige Aufgabe abhaken: Der Ring zählt sie als geschafft, wie der Ring auf der Startseite im Web.

## Uhr (OnePlus Watch 3)

Beide APKs müssen mit demselben Release-Schlüssel signiert sein.

- [x] Uhr-App per `adb` installiert, Handy-App ist angemeldet: Die Uhr zeigt nach kurzer Zeit die Liste. (07.12.2026)
- [ ] Abhaken auf der Uhr kommt am Handy und im Web an.
- [x] Selbst-Update (D-144): Server bietet eine neuere Uhr-App an. Uhr-App öffnen, die Karte „Uhr-App … ist vom Handy da“ erscheint; nach „Erlauben“ bzw. beim Schließen ist die neue Version installiert. Ein weiteres Update kommt später ohne Rückfrage. (08.12.2026)
- [ ] Neue Aufgabe per Sprache und per Tastatur auf der Uhr.
- [ ] Kachel auf der Uhr zeigt die nächsten Aufgaben.
- [ ] Komplikation „Mantado: offen heute“ auf einem Zifferblatt: Zahl bzw. Ring stimmt und ändert sich nach dem Abhaken auf Uhr oder Handy (D-136).
- [ ] Komplikation „Mantado: Diktat“ startet das Diktat.
- [ ] Diktat auf der Uhr: „Milch Komma Brot holen“ ergibt zwei Aufgaben, „Brot und Butter kaufen“ eine (D-146).
- [ ] Kachel (D-145): Ring füllt sich beim Abhaken, Mikrofon startet das Diktat, bei allem erledigt erscheint der Manta.
- [ ] Erinnerung erscheint auch auf der Uhr.
- [ ] Projektsymbol (D-171): Neben dem Projektnamen steht das Symbol in der Projektfarbe (Handy-App ab 0.10).
- [ ] Diktat mit Datum (D-162): „Arzt morgen 9 Uhr“ ergibt am Handy die Aufgabe „Arzt“ für morgen um 9:00.
- [ ] Neues Uhr-Icon (D-173) in der App-Liste der Uhr.

## Linux-App

- [ ] Benachrichtigungen kommen bei minimiertem Fenster.
- [ ] Kommentare und Einkaufsliste wie im Web.
- [ ] Strg K öffnet die Suche, die Tasten n, /, j, k, x, g und ? funktionieren (D-161).
- [ ] Mehrfachauswahl mit Strg-Klick und Umschalt-Klick wie im Web (D-163).

## Sicherung

- [ ] Auf dem Server `backup.sh` von Hand laufen lassen: Archiv entsteht, das Log nennt das richtige Volume.
- [ ] Optional auf einem Testsystem: `restore.sh` mit diesem Archiv, danach melden sich alle Geräte ohne Fehler und zeigen den Stand des Backups.
