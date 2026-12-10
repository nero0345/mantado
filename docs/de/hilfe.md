# Häufige Fragen und Probleme

[English](../en/faq.md) · [Zur Übersicht](../../README.de.md)

## Allgemein

**Gibt es eine iPhone-App?**
Keine eigene. Auf iPhone und iPad Mantado in Safari öffnen und zum Home-Bildschirm hinzufügen, siehe [Browser](browser.md). Dann klappen auch Benachrichtigungen.

**Schickt Mantado meine Daten irgendwohin?**
Nein. Die Daten bleiben auf dem eigenen Server und den eigenen Geräten. Einzige Ausnahme sind Benachrichtigungen im Browser: Der Server übergibt sie dem Push-Dienst des jeweiligen Browsers (Google bei Chrome, Mozilla bei Firefox, Apple bei Safari, Microsoft bei Edge), der sie zustellt. Der Inhalt ist Ende-zu-Ende verschlüsselt, der Push-Dienst kann ihn nicht lesen. Die Android- und die Linux-App nutzen gar keinen Push-Dienst.

**Können sich mehrere Gruppen einen Server teilen?**
Mantado ist für eine Gruppe pro Server gedacht, etwa eine WG, einen Verein oder ein kleines Team. Alle Konten sehen die Namen der anderen, damit man Aufgaben vergeben kann. Aufgaben und Projekte selbst sehen nur die Personen, denen sie gehören oder mit denen sie geteilt sind.

**Geht Mantado ohne Server?**
Auf Android ja, siehe [Android ohne Server](ohne-server.md). Web-App und Linux-App brauchen einen Server.

## Anmelden

**Ich habe mein Passwort vergessen.**
Ein Admin kann unter Einstellungen → Nutzer verwalten ein neues setzen. Hat der einzige Admin sein Passwort vergessen, setzt man es auf dem Server zurück: `docker exec mantado mantado-admin reset-password <name>`, siehe [Admin-Passwort vergessen](server-betrieb.md#admin-passwort-vergessen).

**„Zu viele Versuche“.**
Nach zu vielen Fehlversuchen (`LOGIN_RATE_LIMIT_PER_MINUTE`, Standard 10 pro Minute) lehnt der Server weitere Anmeldungen von derselben Adresse kurz ab. Eine Minute warten und noch mal versuchen. Trifft es alle gleichzeitig, sieht der Server vermutlich die Adresse des Reverse Proxys statt der echten. Dann `TRUST_PROXY` prüfen.

**Der Einladungslink funktioniert nicht.**
Ein Link gilt 72 Stunden und nur einmal. Einfach einen Admin um einen neuen bitten.

**Ein Handy ist weg.**
Unter Einstellungen → Geräte sperren. Es ist sofort abgemeldet und bekommt keine Daten mehr. Wer zusätzlich sein Passwort ändert, meldet damit alle anderen Geräte ab.

## Benachrichtigungen

**Im Browser kommen keine Benachrichtigungen.**
- Mantado muss über HTTPS geöffnet sein. Über `http://` gibt es keine Benachrichtigungen.
- Auf iPhone und iPad muss Mantado vorher zum Home-Bildschirm hinzugefügt sein.
- Unter Einstellungen → Benachrichtigungen prüfen, ob sie für diesen Browser an sind und keine Ruhezeit oder abgewählter Wochentag sie blockiert. „Testnachricht senden“ zeigt, ob die Zustellung klappt.
- Der Browser muss Benachrichtigungen für die Seite erlauben, das Betriebssystem für den Browser.
- Der Server braucht ausgehende HTTPS-Verbindungen zu den Push-Diensten.

**Hinweise auf Änderungen kommen auf Android spät.**
Erinnerungen plant das Handy selbst, sie kommen pünktlich. Änderungen anderer holt die App beim Abgleich: sofort, solange sie offen ist, sonst etwa alle 15 Minuten. Dauert es deutlich länger, ist vermutlich die Akku-Optimierung noch an: Mehr → Zuverlässigkeit → „Akku-Optimierung ausschalten“. Manche Hersteller haben zusätzlich eigene Energiespar-Einstellungen. Auch dort sollte Mantado im Hintergrund laufen dürfen.

**Erinnerungen kommen zur falschen Zeit.**
Erinnerungszeiten rechnet Mantado in der Zeitzone des Servers, das ist die Einstellung `TZ` auf dem Server (Standard `Europe/Berlin`). Auf die eigene Zeitzone setzen und den Container neu erstellen. Auch ein Gerät, dessen Uhr weit danebenliegt, kann stören. Die Zeit dort am besten automatisch stellen lassen.

## Abgleich und Server

**Änderungen anderer Geräte erscheinen erst nach dem Neuladen.**
Der Reverse Proxy puffert den Event-Stream `/api/v1/events` oder schließt ihn zu früh. Er darf ihn nicht puffern, und sein Lese-Timeout muss über 25 Sekunden liegen. Siehe [Reverse Proxy](server-installation.md#reverse-proxy-und-https).

**Anhänge scheitern mit „413“ oder „Request Entity Too Large“.**
Kommt das vom Proxy, ist sein Upload-Limit zu klein (im Nginx Proxy Manager unter „Advanced“: `client_max_body_size 30m;`). Lehnt Mantado selbst ab, ist die Datei größer als `MAX_ATTACHMENT_MB` oder der Platz für alle Anhänge (`ATTACHMENT_STORAGE_GB`) ist voll. Unter Einstellungen → Speicher für Anhänge steht die Belegung.

**Eine Änderung wurde „nicht gespeichert“.**
Änderungen, die der Server abgelehnt hat (etwa weil die Aufgabe inzwischen gelöscht ist oder die Person keinen Zugriff mehr hat), stehen im Server-Log als `change refused`, mit Grund. Siehe [Logs](server-betrieb.md#logs).

**Die Android-App erreicht den Server im Heimnetz nicht.**
Die Adresse mit `http://` und Port prüfen. Neuere Android-Versionen brauchen die Berechtigung für Geräte im lokalen Netzwerk. Wurde sie abgelehnt, in den Systemeinstellungen bei Mantado erlauben. Von unterwegs funktioniert eine lokale Adresse natürlich nicht, dafür ist die HTTPS-Adresse hinter dem Reverse Proxy da.

## Uhr

**Die Uhr meldet „Handy nicht erreichbar“.**
- Auf dem gekoppelten Handy muss die Mantado-App installiert und angemeldet sein. Dort einmal öffnen.
- Die Uhr muss mit dem Handy verbunden sein (Bluetooth oder dasselbe WLAN).
- Handy- und Uhr-App brauchen dieselbe App-ID und denselben Signaturschlüssel. Eine selbst gebaute Uhr-App findet keine Handy-App von GitHub und umgekehrt. Beide aus derselben Quelle installieren.
- Vor Version 0.9.2 der Handy-App (0.6.1 der Uhr-App) hieß die App-ID `org.familytasks.app`, seitdem `org.mantado.app`. Wer eine ältere Version hatte, deinstalliert die alten Apps auf Handy und Uhr und installiert auf beiden die neuen. Ein Server-Konto gleicht nach dem Anmelden alles wieder ab. Bei einem lokalen Konto ohne Server vorher in der alten App eine Sicherung erstellen und in der neuen einlesen.

**Die Uhr zeigt keine Liste für heute.**
Sie bekommt die Liste vom Handy. Mantado auf dem Handy einmal öffnen und das Handy in der Nähe der Uhr lassen.

**Die Uhr bekommt keine neue Version.**
- Das Handy bringt nur Versionen, die der Server anbietet (siehe [Betrieb](server-betrieb.md#android-app-zum-herunterladen-anbieten)), und nur mit einem Server-Konto.
- Übertragen wird beim Abgleich mit der Uhr. Mantado auf der Uhr öffnen, das Handy in der Nähe lassen. Kommt nichts an, versucht es das Handy nach zwölf Stunden noch einmal.
- Steht in Mantado auf der Uhr „ist vom Handy da“, fehlt die Erlaubnis: „Erlauben“ antippen und „Unbekannte Apps installieren“ einschalten. Steht dort „wird installiert, sobald du Mantado schließt“, die App einfach schließen.
- Eine Uhr-App, die das Selbst-Update noch nicht kennt, kommt ein letztes Mal per adb auf die Uhr ([Uhr](uhr.md#installieren)).

## Updates auf Android

**„App nicht installiert“ beim Update.**
Die neue APK ist mit einem anderen Schlüssel signiert als die installierte, zum Beispiel eine selbst gebaute über einer von GitHub. Android lässt Updates nur mit demselben Schlüssel zu. Die alte App vorher deinstallieren. Ein Server-Konto lädt nach dem Anmelden alles neu; noch nicht gesendete Offline-Änderungen gehen dabei verloren. Bei einem lokalen Konto vorher eine Sicherung erstellen.

**Die App bietet kein Update an.**
Sie fragt nur, wenn der Server die App anbietet (siehe [Betrieb](server-betrieb.md#android-app-zum-herunterladen-anbieten)), und höchstens alle sechs Stunden. Mehr → App → Aktualisierung → „Nach Updates suchen“ fragt sofort. Lokale Konten ohne Server fragen nicht.

## Weitere Hilfe

Ins Server-Log schauen (`docker compose logs -f`). Ist es ein Fehler in Mantado, auf [GitHub](https://github.com/nero0345/mantado/issues) ein Issue anlegen: was du gemacht hast, was du erwartet hast und was passiert ist. Passwörter, Tokens und persönliche Daten weglassen.
