# Mantado in the browser

[Deutsch](../de/browser.md) · [Back to overview](../../README.md)

The web app has the full range of functions and works in every current browser. It is also the way to use Mantado on iPhone, iPad, Windows and macOS.

## Signing in

Open the address of your Mantado server, for example `https://mantado.example.org`, and sign in with user name and password.

If you got an invitation link, simply open it. The sign-in page opens in invitation mode with the code already filled in. Choose a user name, a display name and a password (at least 10 characters). The link is valid for 72 hours and works only once.

## Installing as an app

Over HTTPS, Mantado can be installed like an app. It then opens in its own window, starts faster and works offline.

- **Chrome, Edge (Windows, macOS, Linux, Android):** the install icon in the address bar, or menu → "Install Mantado".
- **Safari on iPhone and iPad:** share button → "Add to Home Screen".
- **Safari on macOS:** File → "Add to Dock".
- **Firefox on the desktop** cannot install web apps; Mantado still works there as a normal tab.

Over plain `http://` (for example `http://192.168.1.20:3000` at home) Mantado works, but cannot be installed, has no offline mode and gets no notifications.

## Offline

Once installed or opened over HTTPS, the browser keeps a copy of the app and your data. Without a connection you can keep working: tick off, create, edit. The changes are sent as soon as the server is reachable again. Attachments added offline wait in a queue.

## Notifications

Each browser switches notifications on for itself: Settings → Notifications. There you also set quiet hours and weekdays for this device and can send a test message. Notifications arrive even when Mantado is not open, as long as the browser is running.

- On iPhone and iPad, Mantado must be added to the home screen first, otherwise Safari offers no notifications.
- Reminders come with "Done" and "Tomorrow". A click on a notification opens a quick view with all current reminders, where you can tick off, postpone or snooze.
- Notifications about changes go only to the person who is supposed to do the task.
- When a task is done or postponed on one device, the notification disappears on the others.

Default reminders are set per person under "My default reminders": new accounts get 15 minutes before tasks with a time, and noon of the day before for all-day tasks. Each task can override this.

## Settings per device

Some settings apply only to this browser: color scheme and language (under "Appearance"), notifications and quiet hours. Everything else (profile, default reminders, tasks) is the same on all devices.

## Help in the app

The sidebar has "Help", on a phone it is under Settings → "Open help". It briefly explains the main things and what helps when something goes wrong, with a search field. Small question marks next to repeat, assignee and quiet hours show the matching entry right there.

At the top of the start page a "Did you know?" card shows one tip after another, such as what quick add recognises or which keyboard shortcuts exist. Each tip comes only once in this browser, the × hides them all. When an update brings an important feature, a new tip appears for it. All of them are in the help under "Tips".

## Getting the Android app

If the server offers the Android app, Settings shows "Download Android app". See [Android](android.md).
