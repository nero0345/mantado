# Wear-OS-Uhr

[English](../en/watch.md) · [Zur Übersicht](../../README.de.md)

Die Uhr-App zeigt „Heute“ (Überfälliges und heutige Aufgaben) zum Abhaken, nimmt neue Aufgaben per Diktat oder Tastatur in die Inbox auf und bringt eine Kachel fürs Zifferblatt mit. Nach jeder neuen Aufgabe kommt „Noch eine“ für die nächste.

Sie spricht nie selbst mit dem Server, sondern nur mit der Mantado-App auf dem gekoppelten Handy, über Bluetooth oder WLAN in der Nähe. Ohne Handy zeigt sie den letzten Stand. Abgehakte und neue Aufgaben warten auf der Uhr, bis das Handy wieder da ist („Wartet aufs Handy“). Anhänge zeigt sie nur als Anzahl.

## Voraussetzungen

- Wear OS 3 oder neuer.
- Die Uhr ist über die Wear-OS-App von Google (oder die App des Uhrenherstellers) mit dem Handy gekoppelt.
- Auf dem Handy ist die Mantado-App installiert und angemeldet. Ein [lokales Konto ohne Server](ohne-server.md) geht auch.
- Handy- und Uhr-App stammen aus derselben Quelle, haben also dieselbe App-ID und dieselbe Signatur. Eine Uhr-APK von GitHub funktioniert nur mit einer Handy-APK von GitHub, eine selbst gebaute nur mit einer selbst gebauten Handy-App mit demselben Schlüssel. Sonst zeigt die Uhr „Handy nicht erreichbar“.

## Installieren

Auf der Uhr lässt sich eine APK nicht einfach öffnen. Üblich ist `adb` über WLAN von einem Computer aus. `adb` gehört zu den Platform Tools des Android SDK; unter Debian und Ubuntu steckt es im Paket `adb`.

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

Mantado einmal auf der Uhr öffnen. Sie fragt nach der Berechtigung für Benachrichtigungen. Die Kachel fügt man über langes Drücken auf das Zifferblatt oder in der Kachelauswahl hinzu.

## Komplikationen und Seitentaste

Zifferblätter mit freien Feldern (Komplikationen) können zwei Dinge von Mantado zeigen. Zum Einrichten lange auf das Zifferblatt drücken, „Bearbeiten“ wählen und ein Feld antippen:

- **„Mantado: offen heute“** zeigt, wie viele Aufgaben heute noch offen sind, als Zahl oder als Ring, der sich mit dem Erledigten füllt. Ist alles geschafft, steht dort ein Haken. Antippen öffnet Mantado.
- **„Mantado: Diktat“** ist ein Mikrofon. Antippen startet sofort das Diktat für eine neue Aufgabe.

Für die Seitentaste gibt es in der App-Liste der Uhr einen eigenen Eintrag **„Mantado Diktat“**, der direkt das Diktat öffnet. Den legt man in den Einstellungen der Uhr auf eine Taste; der Menüpunkt heißt je nach Hersteller etwa „Tasten anpassen“ oder „Tasten und Gesten“. Soll die Taste die App öffnen, dort einfach „Mantado“ wählen.

Updates kommen auf demselben Weg. Die Daten bleiben, solange die Signatur gleich ist.

## Erinnerungen

Erinnerungen kommen vom Handy und erscheinen über die normale Spiegelung auch auf der Uhr. Ist das Handy im Moment der Erinnerung nicht verbunden, zeigt die Uhr sie selbst an, mit „Erledigt“ als Aktion.

## Sprache und Aussehen

Die Uhr folgt der Sprache ihres Systems und ist immer dunkel, wie es bei Wear OS üblich ist.
