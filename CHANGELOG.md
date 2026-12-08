# Changelog

All notable changes to Mantado. A release tag `v1.2.3` is the version of every part: server, web client, Linux app, phone and watch app. The section with the same number becomes the text of the release on GitHub. Why things are the way they are is recorded in [docs/ENTSCHEIDUNGEN.md](docs/ENTSCHEIDUNGEN.md) (German); the numbers in brackets point there.

## 0.9.7

- Mantado no longer presents itself as a family app. The new tagline “Share. Remind. Tick off.” (German “Teilen. Erinnern. Abhaken.”) is in the Linux package, the web app, the READMEs and the promo clip. In the settings the section is now called “Account”, and labels apply to “all users” (D-147).
- After creating an account from an invitation in the browser of an Android phone, the web app offers the Android app once, with download button and server address. Other devices see nothing new (D-148).
- Deleting a shopping list now deletes its items too, for every member, instead of moving them to the Inbox as tasks. The confirmation says so (D-149).
- Download buttons that are links now show their text in the right colour.

## 0.9.6

The first release. Mantado has been in daily use since November 2026; this is everything up to that point.

### Tasks and projects

- Tasks with due date and time, notes, labels, assignee and one level of subtasks (D-001, D-030).
- Projects with members, colours, filters and a Kanban board whose columns are the task status (D-071, D-099).
- "Today" start page with "Mine" and "Delegated", a task list with search and filters, quick capture everywhere (D-041, D-100, D-102).
- Recurring tasks: daily, weekly on chosen days, monthly by date or weekday, yearly, or counted from completion (D-089 to D-092).
- Calendar for 1 day, 7 days, a week or 3 weeks, without an hour grid (D-093, D-101).
- Postpone by tapping or swiping, never into the past (D-053, D-098).
- Comments on tasks and a shared shopping list (D-123, D-124).
- Attachments up to 25 MB; photos are scaled down before upload (D-073 to D-079).

### Reminders and notifications

- Personal reminders per task, with default reminders for tasks you do yourself (D-043, D-044, D-056).
- Web Push in the browser without a third-party service; Android fetches its messages itself (D-046, D-059).
- Quiet hours and notification days per device, snooze, "Done" right from the notification (D-049, D-051, D-111, D-112).
- Notifications about changes go to the person who has to do the task (D-050, D-055).

### Apps

- Web client as an installable PWA that also works offline (D-013, D-054).
- Linux app (Tauri) with tray icon, autostart and native notifications (D-086 to D-088).
- Android app with sync, exact reminders, sharing into Mantado, shortcuts, a quick settings tile, voice capture and two home screen widgets (D-063, D-120 to D-122, D-128, D-135).
- Android without a server: a local account on the phone, with backup and a later move to a server (D-113).
- Wear OS app via the phone: today list, ticking off, dictation, a tile with progress ring and microphone, and complications; a spoken "comma" splits dictation into several tasks (D-080 to D-085, D-136, D-145, D-146).
- The watch app updates itself: the phone fetches a newer version from the server and hands it to the watch; the phone and web app offer it for download for the first installation (D-144).
- English as a second language in every app and in the server's messages (D-115).
- Ten colour schemes per device, a short introduction on first start and a help page in every app (D-114, D-118, D-137, D-139).

### Server and operation

- One Docker image with API and web client; SQLite with migrations on start (D-006, D-014, D-095).
- Sync with per-field conflict resolution, so offline changes on several devices merge (D-015 to D-022).
- Invitations by link, device tokens that can be revoked, an account rescue from the shell (D-009, D-036, D-133).
- Backup and restore scripts; the server offers the newest Android app for download and the Linux app comes from an apt repository (D-125, D-127, D-134).
- A security audit with all findings fixed (D-129 to D-131).
