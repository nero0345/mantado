# Wear OS watch

[Deutsch](../de/uhr.md) · [Back to overview](../../README.md)

The watch app shows "Today" (overdue and today's tasks) to tick off, takes new tasks by dictation or keyboard into the Inbox, and brings a tile for the watch face. After each new task it offers "Another one" for the next.

It never talks to the server itself, only to the Mantado app on the paired phone, over Bluetooth or Wi-Fi nearby. Without the phone it shows the last known state; ticked-off and new tasks wait on the watch until the phone is back ("Waiting for the phone"). Attachments are shown only as a count.

## Requirements

- Wear OS 3 or newer.
- The watch is paired with the phone through Google's Wear OS app (or the watch maker's app).
- The Mantado Android app is installed on the phone and signed in. A [local account without a server](local-mode.md) works too.
- Phone app and watch app come from the same source, so they have the same app ID and the same signature. A watch APK from GitHub works only with a phone APK from GitHub, a self-built one only with a self-built phone app using the same key. Otherwise the watch shows "Phone not reachable".

## Installing

Wear OS has no simple way to open an APK on the watch. The usual way is `adb` over Wi-Fi from a computer. `adb` is part of the Android SDK Platform Tools; on Debian and Ubuntu it is in the package `adb`.

1. On the watch, enable developer options: under Settings → System → About, tap "Build number" seven times. The exact path differs a little between watches.
2. Settings → Developer options: switch on "ADB debugging" and "Wireless debugging". Watch and computer must be in the same Wi-Fi.
3. Under "Wireless debugging" → "Pair new device" the watch shows an address with a pairing port and a code. On the computer:

```bash
adb pair <watch-ip>:<pairing-port>
```

4. Enter the code. Then connect with the address shown on the "Wireless debugging" screen itself (a different port):

```bash
adb connect <watch-ip>:<port>
```

5. Install the watch APK:

```bash
adb -s <watch-ip>:<port> install mantado-wear.apk
```

Afterwards switch "Wireless debugging" off again; it drains the battery.

Open Mantado on the watch once. It asks for permission to show notifications. Add the tile by long-pressing the watch face or through the tile list.

## Complications and side button

Watch faces with free slots (complications) can show two things from Mantado. Long-press the watch face, choose "Edit" and tap a slot:

- **"Mantado: open today"** shows how many tasks are still open today, as a number or as a ring that fills with what is done. When all is done it shows a tick. Tap to open Mantado.
- **"Mantado: dictate"** is a microphone. Tap it to start dictating a new task right away.

For the side button the watch's app list has its own entry **"Mantado dictate"**, which opens dictation directly. Assign it to a button in the watch settings; depending on the maker the menu is called something like "Customize keys" or "Buttons and gestures". To open the app instead, pick "Mantado" there.

Updates are installed the same way. The data stays, as long as the signature is the same.

## Reminders

Reminders come from the phone and appear on the watch through the normal notification mirroring. If the phone is not connected at the moment of a reminder, the watch shows it itself, with "Done" as action.

## Language and appearance

The watch follows the language of its system and is always dark, as usual on Wear OS.
