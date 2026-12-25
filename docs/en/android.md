# Android app

[Deutsch](../de/android.md) · [Back to overview](../../README.md)

The Android app can do everything the web app can, and keeps working offline. It needs Android 10 or newer. It is not in the Play Store; you install the APK yourself.

## Getting the app

- **From your own server:** if the admin has published the app there, Settings in the web app shows "Download Android app". Open that page on the phone.
- **From GitHub:** on the [Releases](https://github.com/nero0345/mantado/releases) page, once packages are published there.
- **Build it yourself:** see [development](../ENTWICKLUNG.md#android-app) (German).

Open the downloaded APK. Android asks once whether the browser or file manager may install apps; allow it.

## Signing in

Enter the server address (for example `https://mantado.example.org`), user name and password.

With an invitation: tap "I have an invitation" and paste the whole invitation link, or just the code. The server address is taken from the link. Then choose user name, display name and password.

Without a server: tap "Use without a server", see [Android without a server](local-mode.md).

If the server is in your home network (for example `http://192.168.1.20:3000`), newer Android versions ask for permission to access devices in the local network. Without it the app cannot reach the server. Plain `http://` works, the app warns about it; for everyday use the HTTPS address behind the reverse proxy is the better choice.

## Notifications and reliability

Allow notifications when the app asks. Then, under More → Reliability, tap "Turn off battery optimisation". Without that, Android may delay the background sync, and notifications about changes arrive late.

How notifications work on Android:

- **Reminders** are planned by the app itself and arrive on time, even without a connection. One exception: if you create a task in the browser shortly before its reminder, the phone only learns about it at the next sync. The reminder then comes a little late, as long as it is no more than half an hour old.
- **Changes by others** (a new task for you, a comment) are fetched when syncing: at once while the app is open, otherwise about every 15 minutes.
- A tap on a reminder opens a small card over whatever is on screen. There you can tick off the task, postpone it or snooze it for an hour, without opening the app.

No Google push service is involved.

## Extras

- **Widget "Today":** shows what is overdue and due today. Tap the circle to tick off, the title to open, the plus to add a task. When nothing is left, the manta dozes there.
- **Widget "Open tasks":** small, from 1×1, in the blue of the app. A ring fills with what is done today, the number of open tasks sits inside, next to it "2 of 5 done" and, if needed, "1 overdue". When all is done the ring closes and your manta glides through it. Tap to open "Today".
- **Widget "Shopping list":** shows the open items of one list. Mantado asks which one when you place it, and a long press on the widget changes it. Tap an item to tick it off, the plus opens the list with the cursor in the field.
- **Quick settings tile "New task":** add it in the pulled-down quick settings, it opens quick capture from anywhere.
- **App shortcuts:** long-press the app icon for "New task" and "Today".
- **Share to Mantado:** text, links, photos and files shared from other apps become a task in the Inbox, with the file attached.
- **Voice input:** "Dictate a new task" uses the speech recognition of the system. Mantado itself records nothing and needs no microphone permission.
- **Help:** More › Help explains the main things and what helps when something goes wrong, with search. Small question marks next to repeat, assignee, notifications, reliability and the server address show the matching entry right there.
- **Introduction:** On the first start seven short pages explain what Mantado can do, including what is hard to find alone: what quick add recognises, the swipe and hold gestures and the ways in without opening the app. More › Help › "Show introduction" brings them back.
- **Did you know?:** At the top of "Today" a card shows one tip after another. "Next tip" moves on, "More about it" opens the help entry, the × hides them all. Each tip comes only once; what the introduction already showed is left out. When an update brings an important feature, a new tip appears for it. All of them are in the help under "Tips".
- **Shopping lists:** in a project, "Show as shopping list" turns it into a simple list.

## Updates

If the server offers the app (by default it fetches every new version from GitHub by itself), Mantado checks for a new version when it comes to the front, at most every six hours. A dot on the "More" tab and a card with "Download" show that one is available. Installing is confirmed in the system dialog as usual. Under More → App → Updates you see the installed version and can "Check for updates".

An update installs over the existing app only if it is signed with the same key. Your data stays.

### Updates with Obtainium

Without the server offering the app, [Obtainium](https://github.com/ImranR98/Obtainium) can watch the GitHub releases and install new versions:

1. Install Obtainium (from its GitHub page or F-Droid).
2. "Add app", URL `https://github.com/nero0345/mantado`.
3. In the settings below, set "Filter APKs by regular expression" to `mantado-android`, otherwise Obtainium may pick the watch APK.
4. "Add". Obtainium now reports new releases and installs them.

The APKs on GitHub are signed with the project key. An app you built yourself cannot be updated this way, and the other way round.

## Watch

If you have a Wear OS watch, see [watch](watch.md). The watch needs this app on the paired phone. If the server offers the watch app, More → Watch → "Download watch app" saves it to "Downloads" for the first installation. After that, the app brings newer versions to the watch by itself.

## Signing out

More → Sign out removes the account and all local data from the phone. What was synced stays on the server. Changes made offline that have not been sent yet are lost, so sign out only while the phone has a connection.
