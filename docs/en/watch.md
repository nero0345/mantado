# Wear OS watch

[Deutsch](../de/uhr.md) · [Back to overview](../../README.md)

The watch app shows "Today" (overdue and today's tasks) to tick off, takes new tasks by dictation or keyboard into the Inbox, and brings a tile for the watch face. After each new task it offers "Another one" for the next. When dictating, a spoken "comma" separates several tasks: "milk comma fetch bread" becomes "Milk" and "Fetch bread". An "and" stays part of the title ("buy bread and butter"); typed text always stays one task.

It never talks to the server itself, only to the Mantado app on the paired phone, over Bluetooth or Wi-Fi nearby. Without the phone it shows the last known state; ticked-off and new tasks wait on the watch until the phone is back ("Waiting for the phone"). Attachments are shown only as a count.

## Requirements

- Wear OS 3 or newer.
- The watch is paired with the phone through Google's Wear OS app (or the watch maker's app).
- The Mantado Android app is installed on the phone and signed in. A [local account without a server](local-mode.md) works too.
- Phone app and watch app come from the same source, so they have the same app ID and the same signature. A watch APK from GitHub works only with a phone APK from GitHub, a self-built one only with a self-built phone app using the same key. Otherwise the watch shows "Phone not reachable".

## Installing

The watch APK (`mantado-wear-<version>.apk`) is attached to every [release](https://github.com/nero0345/mantado/releases). If your own server offers the apps, you can get it there directly: in the Android app under More → Watch → "Download watch app" (the file goes to "Downloads" on the phone) and in the web app under Settings → "Download watch app".

Wear OS has no simple way to open an APK on the watch. For the first installation the usual way is `adb` over Wi-Fi from a computer; after that, updates come from the phone (see [below](#updates)). `adb` is part of the Android SDK Platform Tools; on Debian and Ubuntu it is in the package `adb`.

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

Without a computer, use an installer app on the phone that speaks adb over Wi-Fi; the Play Store has several, for example when searching for "install APK on Wear OS". Steps 1 to 3 stay the same. Enter address, pairing port and code in the installer app and pick the watch APK from "Downloads".

Open Mantado on the watch once. It asks for permission to show notifications. Add the tile by long-pressing the watch face or through the tile list.

## Tile, complications and side button

The "Today" tile shows the next two open tasks with the colour of their project, overdue ones in red, and below how many more follow. A ring along the edge fills with what is done today, overdue tasks ticked off included. When everything is done, the manta rests there. The round microphone at the bottom starts dictation right away; tapping a task opens Mantado.

Watch faces with free slots (complications) can show two things from Mantado. Long-press the watch face, choose "Edit" and tap a slot:

- **"Mantado: open today"** shows how many tasks are still open today, overdue ones included, as a number or as a ring that fills with what is done. Only when all is done does it show a tick. Tap to open Mantado.
- **"Mantado: dictate"** is a microphone, on watch faces with coloured slots a round blue button. Tap it to start dictating a new task right away.

At the very bottom of the list, "Version and updates" leads to a small overview: which version runs on the watch, whether the phone is reachable and how old the list is. "Check for update" has the phone ask the server right away and send a newer watch app straight over.

A side button can open Mantado like any app; depending on the maker the menu in the watch settings is called something like "Customize keys" or "Buttons and gestures". The microphone is right at the top of the app.

## Updates

The phone app brings new versions to the watch by itself. When the Mantado server offers a newer watch app (see [server operation](server-operation.md#offering-the-android-app-for-download)), the phone downloads it at the next sync with the watch, checks size and checksum and sends it over Bluetooth or Wi-Fi. The watch checks again that the file is a newer Mantado with the same signature and installs it itself.

The first update needs a permission on the watch. Mantado then shows "Watch app … has arrived from the phone" with the button "Allow". It opens the setting "Install unknown apps" for Mantado; switch it on there and confirm the notice with OK. While Mantado is open, the update waits until you close the app, or you tap "Install now". After that, updates run in the background without asking. Sometimes Android still wants a confirmation, for example for two updates shortly after each other. Mantado then says "is waiting for your confirmation" with "Install".

With a local account without a server there are no updates through the phone; use `adb install -r` as above. The data stays with every update, as long as the signature is the same.

## Reminders

Reminders come from the phone and appear on the watch through the normal notification mirroring. If the phone is not connected at the moment of a reminder, the watch shows it itself, with "Done" as action.

## Language and appearance

The watch follows the language of its system and is always dark, as usual on Wear OS.
