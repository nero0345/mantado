# Wear-OS-Uhr

[English](../en/watch.md) · [Zur Übersicht](../../README.de.md)

Die Uhr-App zeigt „Heute“ (Überfälliges und heutige Aufgaben) zum Abhaken, nimmt neue Aufgaben per Diktat oder Tastatur in die Inbox auf und bringt eine Kachel fürs Zifferblatt mit. Nach jeder neuen Aufgabe kommt „Noch eine“ für die nächste. Beim Diktat trennt ein gesprochenes „Komma“ mehrere Aufgaben: Aus „Milch Komma Brot holen“ werden „Milch“ und „Brot holen“. Ein „und“ bleibt Teil des Titels („Brot und Butter kaufen“), getippter Text bleibt immer eine Aufgabe.

Sie spricht nie selbst mit dem Server, sondern nur mit der Mantado-App auf dem gekoppelten Handy, über Bluetooth oder WLAN in der Nähe. Ohne Handy zeigt sie den letzten Stand. Abgehakte und neue Aufgaben warten auf der Uhr, bis das Handy wieder da ist („Wartet aufs Handy“). Anhänge zeigt sie nur als Anzahl.

## Voraussetzungen

- Wear OS 3 oder neuer.
- Die Uhr ist über die Wear-OS-App von Google (oder die App des Uhrenherstellers) mit dem Handy gekoppelt.
- Auf dem Handy ist die Mantado-App installiert und angemeldet. Ein [lokales Konto ohne Server](ohne-server.md) geht auch.
- Handy- und Uhr-App stammen aus derselben Quelle, haben also dieselbe App-ID und dieselbe Signatur. Eine Uhr-APK von GitHub funktioniert nur mit einer Handy-APK von GitHub, eine selbst gebaute nur mit einer selbst gebauten Handy-App mit demselben Schlüssel. Sonst zeigt die Uhr „Handy nicht erreichbar“.

## Installieren

Die Uhr-APK (`mantado-wear-<version>.apk`) hängt an jedem [Release](https://github.com/nero0345/mantado/releases). Bietet der eigene Server die Apps an, gibt es sie auch direkt dort: in der Android-App unter Mehr → Uhr → „Uhr-App herunterladen“ (die Datei landet in „Downloads“ auf dem Handy) und in der Web-App unter Einstellungen → „Uhr-App herunterladen“.

Auf der Uhr lässt sich eine APK nicht einfach öffnen. Für die erste Installation ist `adb` über WLAN von einem Computer aus üblich, danach kommen Updates vom Handy (siehe [unten](#updates)). `adb` gehört zu den Platform Tools des Android SDK; unter Debian und Ubuntu steckt es im Paket `adb`.

1. Auf der Uhr die Entwickleroptionen freischalten: unter Einstellungen → System → Info siebenmal auf „Build-Nummer“ tippen. Der genaue Weg unterscheidet sich etwas je nach Uhr.
2. Einstellungen → Entwickleroptionen: „ADB-Debugging“ und „Debugging über WLAN“ einschalten. Uhr und Computer müssen im selben WLAN sein.
3. Unter „Debugging über WLAN“ → „Neues Gerät koppeln“ zeigt die Uhr eine Adresse mit Kopplungs-Port und einen Code. Am Computer:

```bash
adb pair <ip-der-uhr>:<kopplungs-port>
```

4. Den Code eingeben. Dann mit der Adresse verbinden, die direkt auf der Seite „Debugging über WLAN“ steht (ein anderer Port):

```bash
adb connect <ip-der-uhr>:<port>
```

5. Die Uhr-APK installieren:

```bash
adb -s <ip-der-uhr>:<port> install mantado-wear.apk
```

Danach „Debugging über WLAN“ wieder ausschalten, es kostet Akku.

Ohne Computer geht es mit einer Installer-App auf dem Handy, die adb über WLAN beherrscht; im Play Store findet man solche Apps etwa mit der Suche nach „Wear OS APK installieren“. Die Schritte 1 bis 3 sind dieselben. Adresse, Kopplungs-Port und Code gibt man dann in der Installer-App ein und wählt die Uhr-APK aus „Downloads“.

Mantado einmal auf der Uhr öffnen. Sie fragt nach der Berechtigung für Benachrichtigungen. Die Kachel fügt man über langes Drücken auf das Zifferblatt oder in der Kachelauswahl hinzu.

## Kachel, Komplikationen und Seitentaste

Die Kachel „Heute“ zeigt die nächsten beiden offenen Aufgaben mit der Farbe ihres Projekts, Überfälliges in Rot, darunter, wie viele noch folgen. Ein Ring am Rand füllt sich mit dem, was heute erledigt ist, auch mit abgehakten überfälligen Aufgaben. Ist alles geschafft, ruht dort der Manta. Das runde Mikrofon unten startet sofort das Diktat, ein Tipp auf eine Aufgabe öffnet Mantado.

Zifferblätter mit freien Feldern (Komplikationen) können zwei Dinge von Mantado zeigen. Zum Einrichten lange auf das Zifferblatt drücken, „Bearbeiten“ wählen und ein Feld antippen:

- **„Mantado: offen heute“** zeigt, wie viele Aufgaben heute noch offen sind, Überfälliges eingeschlossen, als Zahl oder als Ring, der sich mit dem Erledigten füllt. Erst wenn alles geschafft ist, steht dort ein Haken. Antippen öffnet Mantado.
- **„Mantado: Diktat“** ist ein Mikrofon, auf Zifferblättern mit farbigen Feldern ein blauer runder Knopf. Antippen startet sofort das Diktat für eine neue Aufgabe.

Ganz unten in der Liste führt „Version und Updates“ zu einer kleinen Übersicht: welche Version auf der Uhr läuft, ob das Handy erreichbar ist und von wann die Liste stammt. „Nach Update suchen“ lässt das Handy sofort beim Server nachfragen und eine neuere Uhr-App gleich herüberschicken.

Auf eine Seitentaste lässt sich Mantado wie jede App legen; der Menüpunkt in den Einstellungen der Uhr heißt je nach Hersteller etwa „Tasten anpassen“ oder „Tasten und Gesten“. Das Mikrofon steht in der App ganz oben.

## Updates

Neue Versionen bringt die Handy-App selbst auf die Uhr. Bietet der Mantado-Server eine neuere Uhr-App an (siehe [Server betreiben](server-betrieb.md#android-app-zum-herunterladen-anbieten)), lädt das Handy sie beim nächsten Abgleich mit der Uhr herunter, prüft Größe und Prüfsumme und schickt sie über Bluetooth oder WLAN hinüber. Die Uhr prüft noch einmal, ob die Datei eine neuere Mantado-Version mit derselben Signatur ist, und installiert sie selbst.

Beim ersten Update braucht die Uhr eine Erlaubnis. In Mantado steht dann „Uhr-App … ist vom Handy da“ mit dem Knopf „Erlauben“. Er öffnet die Einstellung „Unbekannte Apps installieren“ für Mantado; dort den Schalter einschalten und den Hinweis mit OK bestätigen. Ist Mantado gerade offen, wartet das Update, bis man die App schließt, oder man tippt auf „Jetzt installieren“. Danach laufen Updates ohne Rückfrage im Hintergrund. Manchmal will Android trotzdem eine Bestätigung, etwa bei zwei Updates kurz hintereinander. Dann steht in Mantado „wartet auf deine Bestätigung“ mit „Installieren“.

Mit einem lokalen Konto ohne Server gibt es keine Updates über das Handy, dann wie oben mit `adb install -r`. Die Daten bleiben bei jedem Update erhalten, solange die Signatur gleich ist.

## Erinnerungen

Erinnerungen kommen vom Handy und erscheinen über die normale Spiegelung auch auf der Uhr. Ist das Handy im Moment der Erinnerung nicht verbunden, zeigt die Uhr sie selbst an, mit „Erledigt“ als Aktion.

## Sprache und Aussehen

Die Uhr folgt der Sprache ihres Systems und ist immer dunkel, wie es bei Wear OS üblich ist.
