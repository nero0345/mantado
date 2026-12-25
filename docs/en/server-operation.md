# Running the server

[Deutsch](../de/server-betrieb.md) · [Back to overview](../../README.md)

This page assumes the server was installed as described in [Installing the server](server-install.md). The commands run in the folder with `compose.yml` and `.env`.

## Configuration

All settings come from environment variables, in `.env` or in Portainer under "Environment variables". After a change, recreate the container:

```bash
docker compose up -d
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_DISPLAY_NAME` | empty | First admin account. Only used while the database has no users. |
| `PUBLIC_URL` | (required) | Public address, used for invitation links and as contact for push services. |
| `MANTADO_PORT` | `3000` | Port on the host. |
| `MANTADO_BIND` | `0.0.0.0` | Interface for that port. `127.0.0.1` if the reverse proxy runs on the same host. |
| `TRUST_PROXY` | `true` | Which proxies may report the client address. `true` = proxies on private addresses, `false` = none, or a list of addresses. |
| `TZ` | `Europe/Berlin` | Time zone of the server. Reminders, "today" and all-day reminders are computed in it, no matter where a device is. |
| `MAX_ATTACHMENT_MB` | `25` | Maximum size of one attachment. |
| `ATTACHMENT_STORAGE_GB` | `10` | Storage for all attachments together, `0` = no limit. When full, uploads are refused. Current usage is shown under Settings → Attachment storage. |
| `LOGIN_RATE_LIMIT_PER_MINUTE` | `10` | Login attempts per address and minute. |
| `TOMBSTONE_RETENTION_DAYS` | `30` | Deleted records are removed for good after this many days. Until then they can be brought back under "Recently deleted". |
| `BACKUP_WARN_DAYS` | `3` | When the last backup is older than this many days, all admins get a notification, see [below](#a-warning-when-backups-stop). `0` = off. |
| `MAX_CLOCK_DRIFT_SECONDS` | `600` | Changes stamped further in the future (wrong device clock) get the server time instead. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | empty | Keys for browser notifications. Empty = the server creates them on first start and keeps them in the database. Changing them invalidates all browser subscriptions. |
| `VAPID_SUBJECT` | `PUBLIC_URL` | Contact for the push services (`https://` or `mailto:`). |
| `WEBPUSH_EXTRA_HOSTS` | empty | Browser subscriptions may only point to the push services of Chrome, Vivaldi, Firefox, Safari and Edge. Further hosts, comma-separated, e.g. for a self-hosted push server. Usually empty. |
| `APP_UPDATE_REPO` | `nero0345/mantado` | GitHub repository whose published releases the server offers as update of the phone and watch app, see [below](#offering-the-android-app-for-download). Empty = off. |
| `CORS_ORIGINS` | empty | Extra web origins allowed to call the API. Only needed for development. |
| `LOG_LEVEL` | `info` | `trace`, `debug`, `info`, `warn`, `error` or `silent`. |
| `MANTADO_TAG` | `latest` | Image version (only with the prebuilt image). |

The server needs outgoing HTTPS connections for browser notifications and, every six hours, to ask GitHub for a new Android app (`api.github.com` and `github.com`, without any data about you; off with an empty `APP_UPDATE_REPO`). Nothing else leaves the server.

## Updates

With the prebuilt image:

```bash
docker compose pull
```

```bash
docker compose up -d
```

In Portainer: open the stack, "Pull and redeploy", switch on "Re-pull image". Database migrations run automatically on start. Make a backup before an update; it takes a few seconds.

When building yourself: `git pull`, then `docker compose up -d --build`.

GitOps updates in Portainer are better left off: Portainer would roll out a new commit at once, while GitHub may still be building the matching image.

The image is rebuilt on the 1st of every month with the latest security updates of Alpine and Node. An update then brings no new features, but is still worth installing.

**Going back to an older version:** set `MANTADO_TAG` to the tag of an older image (for example `sha-c677ffe`, see the package page on GitHub) and redeploy. If the newer version has already migrated the database, restore the backup taken before the update first.

## Backup

Everything is in the data volume: the database (including the keys for notifications) and the attachments. Database and attachments belong together; a backup of only the database points to files that are missing.

`deploy/backup.sh` stops the container for a few seconds, packs the whole volume into a `.tgz` archive and starts the container again. `deploy/restore.sh` puts an archive back. Both run on the Docker host itself, not inside the container, usually as root.

### Setting it up

Fetch the scripts into a folder on the host, for example `/opt/mantado`:

```bash
sudo mkdir -p /opt/mantado && cd /opt/mantado
```

```bash
sudo curl -fsSLO https://raw.githubusercontent.com/nero0345/mantado/master/deploy/backup.sh
```

```bash
sudo curl -fsSLO https://raw.githubusercontent.com/nero0345/mantado/master/deploy/restore.sh
```

```bash
sudo chmod 755 backup.sh restore.sh
```

Run a backup once by hand. On the first run Docker downloads the small `alpine` image.

```bash
sudo /opt/mantado/backup.sh
```

At the end it prints `backup ok: /opt/mantado/backups/mantado-<time>.tgz`. The script finds container and volume by itself. Settings, given in front of the command:

| Variable | Default | Meaning |
| --- | --- | --- |
| `MANTADO_CONTAINER` | `mantado` | Container name, only needed if you renamed it. |
| `MANTADO_VOLUME` | the volume mounted at `/data` | Only needed if the data is in a host folder instead of a volume. |
| `BACKUP_DIR` | `/opt/mantado/backups` | Where the archives go. |
| `KEEP_DAYS` | `14` | How many days of archives to keep. |

Example: `BACKUP_DIR=/srv/backup/mantado /opt/mantado/backup.sh`.

The archives contain everything, including the sign-in tokens of all devices. The folder and the archives are therefore readable by root only (`drwx------` and `-rw-------`).

### Every night

```bash
sudo crontab -e
```

Add this line at the end, followed by an empty line:

```text
30 3 * * * /opt/mantado/backup.sh >> /var/log/mantado-backup.log 2>&1
```

Cron uses the time zone of the host (`date` shows it). The next morning `/var/log/mantado-backup.log` should contain a line with `backup ok`.

The archives are on the same machine as the server. Put `BACKUP_DIR` on another disk or copy the archives elsewhere, for example with the backup of the whole VM or container.

The scripts are not part of the image. When they change, fetch them again; updating the container does not replace them.

### A warning when backups stop

After each finished archive `backup.sh` leaves the time in the data volume. Admins see it under Settings → Backup. When the last backup is more than three days old (`BACKUP_WARN_DAYS`), all admins get a notification, then at most one a week until a backup has run again.

If you have been using `backup.sh` for a while, fetch it again once (the `curl` command above). Until then the settings say “No backup known” and no warning is sent. Fetch `restore.sh` again as well: the older version sets the time back to an earlier run when it restores. The server does not see backups made in other ways, for example of the whole VM.

An update of the server does not replace the two scripts, because they are on the host and not in the image. When a later version needs newer ones, a note appears under Settings → Backup. Fetch both again then; the note disappears after the next backup.

### Restoring

```bash
sudo /opt/mantado/restore.sh /opt/mantado/backups/mantado-2026-12-06_0330.tgz
```

The script asks once, stops the container, saves the current state as `mantado-before-restore-<time>.tgz` next to the archive, replaces the volume content with the archive and starts the container again. The log then says `backup restored: all devices resync`.

What the devices notice:

- All apps and browsers sync everything again on their next contact.
- What reached the server after the backup is gone, also on the devices.
- Changes a device had not sent yet (made offline) are sent afterwards.
- Devices that signed in after the backup have to sign in again.

## Logs

```bash
docker compose logs -f
```

or `docker logs -f mantado`. The prebuilt stack limits the log to 3 files of 10 MB. Changes the server refused appear as `change refused` with user, device and reason, which helps when someone reports that something "did not save".

## Users and devices

Under Settings, admins manage accounts: create, rename, make admin, reset password, deactivate. Making an account an admin or resetting a password has to be confirmed with your own password. A deactivated account is signed out on all devices at once.

With “Delete everything” (Settings, admins only, confirmed with their own password) an admin empties the server: all tasks, projects and shopping lists are gone, including everyone else's, with their comments and attachments. Accounts, devices, labels and settings stay, nobody has to sign in again. Devices clean up at their next sync. Attachments keep their disk space for 30 more days, then the server removes them like everything else deleted. Only a backup brings it back.

Every device has its own sign-in. Under Settings → Devices each person sees their devices and can block a lost one. Changing the password signs out all other devices.

Under Settings → Second factor each person can require a code from an authenticator app at sign-in. Someone who loses both phone and recovery codes needs an admin: when the admin resets the password, the second factor is off. This does not apply to an admin's own password; use the command in the next section then.

Other programs sign in with an access key instead of a password, see [Home Assistant and other programs](home-assistant.md).

### Forgotten admin password

If no admin can sign in any more, set a new password from the server. List the accounts:

```bash
docker exec mantado mantado-admin users
```

Then reset the password of one of them:

```bash
docker exec mantado mantado-admin reset-password alex
```

The command prints a new random password and signs out all devices of that account. It also switches off a second factor. Sign in with it and set your own password under Settings. The server can keep running meanwhile.

## Offering the Android app for download

The server can offer the Android app and the watch app itself. The web app then shows "Download Android app" and "Download watch app" in the settings. Installed phone apps show a hint when a newer version is available (they check at most every six hours; installing is still confirmed by hand) and bring a newer watch app to the paired watch by themselves (see [watch](watch.md#updates)).

By default the server takes care of this itself. Half a minute after the start and then every six hours it looks at the latest published [release](https://github.com/nero0345/mantado/releases) on GitHub. If that has a newer phone or watch APK than the one the server offers, the server downloads it, checks it against the `SHA256SUMS` of the release and offers it from then on. The log then shows `android app updated from GitHub` or `watch app updated from GitHub`; if GitHub cannot be reached, a warning, and the server tries again later.

**By hand:** with an empty `APP_UPDATE_REPO`, or for an app you built yourself, publish the APKs yourself. You need the phone APK with `output-metadata.json` and the watch APK with `output-metadata-wear.json`. All four are attached to every release; download them into one folder. If the watch pair is missing, only the phone app is published, and the other way round. `deploy/publish-apk.sh` copies everything into the data volume, no restart needed:

```bash
deploy/publish-apk.sh /path/to/folder-with-apk
```

Without a folder the script takes the build output of the checkout (`apps/android/app/build/outputs/apk/release/` and `apps/android/wear/build/outputs/apk/release/`). It runs where Docker runs; get it like the backup scripts (`https://raw.githubusercontent.com/nero0345/mantado/master/deploy/publish-apk.sh`). For a server on another machine, set `DOCKER_HOST=ssh://user@host` in front.

An APK published by hand stays until a release on GitHub has a higher version. If you build the app with your own signing key, set `APP_UPDATE_REPO` empty (or to your own fork): phones and watches only accept updates signed with the same key.

## Security notes

- There is no open registration. New accounts come from an admin or an invitation link.
- Passwords are stored as hashes; logins are rate-limited per address.
- Each account can switch on a second factor, recommended for admins of a server reachable from the internet.
- Permissions are checked only on the server. A device receives only what its user may see.
- Keep the host and Docker up to date, and install the monthly image rebuilds.
- Backups contain sign-in tokens: store them as carefully as the server itself.
