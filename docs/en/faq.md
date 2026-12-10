# FAQ and troubleshooting

[Deutsch](../de/hilfe.md) · [Back to overview](../../README.md)

## General

**Is there an iPhone app?**
No native one. On iPhone and iPad, open Mantado in Safari and add it to the home screen; see [browser](browser.md). Notifications then work too.

**Does Mantado send my data anywhere?**
No. The data stays on your server and on your devices. The only exception are browser notifications: the server hands them to the push service of the respective browser (Google for Chrome, Mozilla for Firefox, Apple for Safari, Microsoft for Edge), which delivers them. Their content is end-to-end encrypted; the push service cannot read it. The Android and Linux apps use no push service at all.

**Can several groups share one server?**
Mantado is built for one group per server, such as a shared flat, a club or a small team. All accounts can see each other's names, so tasks can be assigned. Tasks and projects themselves are visible only to the people they belong to or are shared with.

**Can I use Mantado without a server?**
On Android, yes: see [Android without a server](local-mode.md). The web app and the Linux app need a server.

## Signing in

**I forgot my password.**
An admin can set a new one under Settings → Manage users. If the only admin forgot the password, reset it on the server with `docker exec mantado mantado-admin reset-password <name>`, see [forgotten admin password](server-operation.md#forgotten-admin-password).

**"Too many attempts".**
After too many failed logins (`LOGIN_RATE_LIMIT_PER_MINUTE`, default 10 per minute) the server refuses further attempts from the same address for a short while. Wait a minute and try again. If this happens to everyone at once, the server probably sees the address of the reverse proxy instead of the real one; check `TRUST_PROXY`.

**The invitation link does not work.**
A link is valid for 72 hours and only once. Ask an admin for a new one.

**A phone was lost.**
Under Settings → Devices, block it. It is signed out at once and gets no more data. Changing the password signs out all other devices as well.

## Notifications

**No notifications in the browser.**
- Mantado must be opened over HTTPS. Over `http://` there are no notifications.
- On iPhone and iPad, Mantado must be added to the home screen first.
- Check under Settings → Notifications that they are on for this browser, and that quiet hours or weekdays are not blocking them. "Send test message" shows whether delivery works.
- The browser itself must allow notifications for the site, and the operating system for the browser.
- The server needs outgoing HTTPS connections to the push services.

**Notifications about changes arrive late on Android.**
Reminders are planned on the phone and come on time. Changes by others are fetched by the app at sync: at once while it is open, otherwise about every 15 minutes. If it takes much longer, battery optimisation is probably still on: More → Reliability → "Turn off battery optimisation". Some manufacturers have their own power-saving settings on top; there, too, Mantado should be allowed to run in the background.

**Reminders come at the wrong time.**
Reminder times are computed in the time zone of the server, the `TZ` setting on the server (default `Europe/Berlin`). Set it to your time zone and recreate the container. A device with a clock that is far off can also confuse things; let it set the time automatically.

## Sync and server

**Changes from other devices only show up after reloading.**
The reverse proxy is buffering the event stream `/api/v1/events` or closes it too early. It must not buffer, and its read timeout must be above 25 seconds. See [reverse proxy](server-install.md#reverse-proxy-and-https).

**Attachments fail with "413" or "Request Entity Too Large".**
If the proxy answers that, its upload limit is too small (in Nginx Proxy Manager: `client_max_body_size 30m;` under "Advanced"). If Mantado itself refuses, the file is larger than `MAX_ATTACHMENT_MB`, or the storage for all attachments (`ATTACHMENT_STORAGE_GB`) is full; Settings → Attachment storage shows the usage.

**A change "did not save".**
Changes the server refused (for example because the task was deleted meanwhile or the person has no access any more) are in the server log as `change refused`, with the reason. See [logs](server-operation.md#logs).

**The Android app cannot reach a server in the home network.**
Check the address including `http://` and port. Newer Android versions need the permission for devices in the local network; if it was denied, allow it in the system settings for Mantado. From outside the home network a local address does not work, of course; the HTTPS address behind the reverse proxy is meant for that.

## Watch

**The watch says "Phone not reachable".**
- The Mantado app must be installed and signed in on the paired phone. Open it there once.
- The watch must be connected to the phone (Bluetooth or the same Wi-Fi).
- Phone app and watch app must have the same app ID and be signed with the same key. A self-built watch app does not find a phone app from GitHub, and the other way round. Install both from the same source.
- Before version 0.9.2 of the phone app (0.6.1 of the watch app) the app ID was `org.familytasks.app`, since then it is `org.mantado.app`. If you used an older version, uninstall the old apps on phone and watch and install the new ones on both. A server account syncs everything again after signing in. With a local account without a server, make a backup in the old app first and restore it in the new one.

**The watch shows no list for today.**
It gets the list from the phone. Open Mantado on the phone once and keep it near the watch.

**The watch does not get a new version.**
- The phone only brings versions the server offers (see [operation](server-operation.md#offering-the-android-app-for-download)), and only with a server account.
- The transfer happens when the watch syncs. Open Mantado on the watch and keep the phone nearby. If nothing arrives, the phone tries again after twelve hours.
- If Mantado on the watch says "has arrived from the phone", the permission is missing: tap "Allow" and switch on "Install unknown apps". If it says "will be installed as soon as you close Mantado", just close the app.
- A watch app that does not know self-update yet goes onto the watch one last time with adb ([watch](watch.md#installing)).

## Android updates

**"App not installed" when updating.**
The new APK is signed with a different key than the installed one, for example a self-built app over one from GitHub. Android allows updates only with the same key. Uninstall the old app first. A server account loads everything again after signing in; unsent offline changes are lost. With a local account, make a backup first.

**The app does not offer an update.**
It only asks if the server offers the app (see [operation](server-operation.md#offering-the-android-app-for-download)), and at most every six hours. More → App → Updates → "Check for updates" asks right away. Local accounts without a server do not ask.

## Still stuck?

Look at the server log (`docker compose logs -f`) and, if it is a bug, open an issue on [GitHub](https://github.com/nero0345/mantado/issues) with what you did, what you expected and what happened. Leave out passwords, tokens and personal data.
