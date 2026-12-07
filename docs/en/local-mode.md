# Android without a server

[Deutsch](../de/ohne-server.md) · [Back to overview](../../README.md)

The Android app also works entirely without a server. Everything then stays on the phone (and on the watch, if you have one). This is a good way to try Mantado, or to use it alone without running a server. You can connect to a server later and take everything along.

The web app and the Linux app always need a server.

## Starting

On the sign-in screen tap "Use without a server", enter your name and tap "Get started". If you already have a backup, choose "Restore backup" instead.

## What works

Everything you do alone: tasks, projects, shopping lists, recurring tasks, reminders, attachments, comments, the widget, the quick settings tile, sharing to Mantado and the watch app.

What is hidden because it needs a server: devices, user management, password, attachment storage, test message, sharing projects with others, the "Mine / Delegated" switch and the Sync section. There is no background sync and no network access for your data.

Attachments stay on the phone.

## Backups

Without a server your data exists only on this phone. Make backups regularly: More → Backup → "Create backup". The backup is one ZIP file with all tasks, projects, settings and attachments. Android's file dialog opens, so you can save it to a cloud folder as well.

To restore, on the sign-in screen choose "Use without a server" → "Restore backup" and pick the ZIP file. This also works on a new phone. A backup from a newer app version is refused with a hint to update the app first.

## Moving to a server later

More → "Connect to a server". Sign in with an existing server account or create one with an invitation. Mantado then transfers all tasks, projects and attachments into that account and continues as a normal server account.

Recurring tasks counted "from completion" are recalculated on the server during the transfer. If such a task was completed long before, the next date can differ from the one shown locally.

A restored backup can also be moved to a server this way.

## Ending it

There is no "Sign out" in this mode. Instead More → "Delete local data" removes everything after asking. Make a backup first if you want to keep anything.
