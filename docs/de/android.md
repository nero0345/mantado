# Android-App

[English](../en/android.md) · [Zur Übersicht](../../README.de.md)

Die Android-App kann alles, was die Web-App kann, und funktioniert auch offline. Sie braucht Android 10 oder neuer. Im Play Store gibt es sie nicht, die APK installiert man selbst.

## App besorgen

- **Vom eigenen Server:** Hat der Admin die App dort bereitgestellt, steht in den Einstellungen der Web-App „Android-App herunterladen“. Die Seite auf dem Handy öffnen.
- **Von GitHub:** auf der Seite [Releases](https://github.com/nero0345/mantado/releases), sobald dort Pakete liegen.
- **Selbst bauen:** siehe [Entwicklung](../ENTWICKLUNG.md#android-app).

Die heruntergeladene APK öffnen. Android fragt einmal, ob der Browser oder Dateimanager Apps installieren darf; das erlauben.

## Anmelden

Server-Adresse (zum Beispiel `https://mantado.example.org`), Benutzername und Passwort eingeben.

Mit Einladung: „Ich habe eine Einladung“ antippen und den ganzen Einladungslink einfügen oder nur den Code. Die Server-Adresse kommt dann aus dem Link. Danach Benutzername, Anzeigename und Passwort festlegen.

Ohne Server: „Ohne Server nutzen“ antippen, siehe [Android ohne Server](ohne-server.md).

Liegt der Server im Heimnetz (etwa `http://192.168.1.20:3000`), fragen neuere Android-Versionen nach der Berechtigung für Geräte im lokalen Netzwerk. Ohne sie erreicht die App den Server nicht. Unverschlüsseltes `http://` funktioniert, die App warnt aber davor. Für den Alltag ist die HTTPS-Adresse hinter dem Reverse Proxy besser.

## Benachrichtigungen und Zuverlässigkeit

Benachrichtigungen erlauben, wenn die App fragt. Danach unter Mehr → Zuverlässigkeit auf „Akku-Optimierung ausschalten“ tippen. Sonst verzögert Android unter Umständen den Abgleich im Hintergrund, und Hinweise auf Änderungen kommen spät.

So kommen Meldungen auf Android:

- **Erinnerungen** plant die App selbst. Sie kommen pünktlich, auch ohne Verbindung. Ausnahme: Legst du eine Aufgabe kurz vor ihrer Erinnerung im Browser an, erfährt das Handy davon erst beim nächsten Abgleich. Die Erinnerung kommt dann etwas später, solange sie nicht älter als eine halbe Stunde ist.
- **Änderungen anderer** (eine neue Aufgabe für dich, ein Kommentar) holt die App beim Abgleich ab: sofort, solange die App offen ist, sonst etwa alle 15 Minuten.
- Ein Tipp auf eine Erinnerung öffnet eine kleine Karte über dem, was gerade auf dem Bildschirm ist. Dort lässt sich die Aufgabe abhaken, verschieben oder für eine Stunde schlummern, ohne die App zu öffnen.

Ein Push-Dienst von Google ist nicht beteiligt.

## Extras

- **Widget „Heute“:** zeigt, was überfällig und heute fällig ist. Tipp auf den Kreis hakt ab, Tipp auf den Titel öffnet, das Plus legt eine Aufgabe an. Ist nichts mehr offen, döst dort der Manta.
- **Widget „Offene Aufgaben“:** klein, ab 1×1, im Blau der App. Ein Ring füllt sich mit dem, was heute erledigt ist, in der Mitte steht die Zahl der offenen Aufgaben, daneben „2 von 5 geschafft“ und, wenn nötig, „1 überfällig“. Ist alles geschafft, schließt sich der Ring und dein Manta gleitet hindurch. Antippen öffnet „Heute“.
- **Widget „Einkaufsliste“:** zeigt die offenen Einträge einer Liste. Welche, fragt Mantado beim Platzieren, mit langem Druck auf das Widget lässt es sich ändern. Tipp auf einen Eintrag hakt ab, das Plus öffnet die Liste mit dem Cursor im Feld.
- **Kachel „Neue Aufgabe“** in den Schnelleinstellungen: öffnet von überall die Schnellerfassung.
- **Verknüpfungen:** langes Drücken auf das App-Symbol zeigt „Neue Aufgabe“ und „Heute“.
- **Teilen an Mantado:** Texte, Links, Fotos und Dateien aus anderen Apps werden eine Aufgabe in der Inbox, Dateien hängen daran.
- **Spracheingabe:** „Neue Aufgabe diktieren“ nutzt die Spracherkennung des Systems. Mantado selbst nimmt nichts auf und braucht keine Mikrofon-Berechtigung.
- **Hilfe:** Mehr › Hilfe erklärt die wichtigsten Abläufe und was hilft, wenn etwas nicht klappt, mit Suche. Kleine Fragezeichen neben Wiederholung, Zuständig, Benachrichtigungen, Zuverlässigkeit und der Server-Adresse zeigen den passenden Eintrag direkt an.
- **Einführung:** Beim ersten Start erklären sieben kurze Seiten, was Mantado kann, auch das, was man allein kaum findet: was die Schnelleingabe erkennt, die Gesten zum Wischen und Halten und die Wege ohne die App zu öffnen. Unter Mehr › Hilfe › „Einführung ansehen“ kommen sie wieder.
- **Wusstest du?:** Oben auf „Heute“ steht eine Karte mit einem Tipp nach dem anderen. „Nächster Tipp“ blättert weiter, „Mehr dazu“ öffnet den Hilfeeintrag, das × blendet alle aus. Jeder Tipp kommt nur einmal; was die Einführung schon gezeigt hat, fehlt. Kommt mit einem Update eine wichtige Funktion dazu, erscheint dafür ein neuer Tipp. Alle stehen in der Hilfe unter „Tipps“.
- **Einkaufslisten:** In einem Projekt macht „Als Einkaufsliste anzeigen“ daraus eine schlichte Liste.

## Updates

Bietet der Server die App an (von Haus aus holt er jede neue Version selbst von GitHub), schaut Mantado beim Öffnen nach einer neuen Version, höchstens alle sechs Stunden. Ein Punkt am Reiter „Mehr“ und dort eine Karte mit „Herunterladen“ zeigen, dass es eine gibt. Die Installation bestätigt man wie gewohnt im Systemdialog. Unter Mehr → App → Aktualisierung stehen die installierte Version und „Nach Updates suchen“.

Ein Update lässt sich nur über die installierte App spielen, wenn es mit demselben Schlüssel signiert ist. Die Daten bleiben erhalten.

### Updates mit Obtainium

Bietet der Server die App nicht an, kann [Obtainium](https://github.com/ImranR98/Obtainium) die Releases auf GitHub beobachten und neue Versionen installieren:

1. Obtainium installieren (von seiner GitHub-Seite oder aus F-Droid).
2. Eine App hinzufügen, als URL `https://github.com/nero0345/mantado`.
3. In den Einstellungen darunter den Filter für APKs per regulärem Ausdruck (englisch „Filter APKs by regular expression“) auf `mantado-android` setzen, sonst nimmt Obtainium womöglich die Uhr-APK.
4. Hinzufügen. Obtainium meldet dann neue Releases und installiert sie.

Die APKs auf GitHub sind mit dem Schlüssel des Projekts signiert. Eine selbst gebaute App lässt sich so nicht aktualisieren und umgekehrt.

## Uhr

Wer eine Wear-OS-Uhr hat, findet alles unter [Uhr](uhr.md). Die Uhr braucht diese App auf dem gekoppelten Handy. Bietet der Server die Uhr-App an, speichert Mehr → Uhr → „Uhr-App herunterladen“ sie für die erste Installation in „Downloads“. Neuere Versionen bringt die App danach selbst auf die Uhr.

## Abmelden

Mehr → Abmelden entfernt das Konto und alle lokalen Daten vom Handy. Was schon abgeglichen ist, bleibt auf dem Server. Offline gemachte Änderungen, die noch nicht gesendet wurden, gehen dabei verloren. Also nur mit Verbindung abmelden.
