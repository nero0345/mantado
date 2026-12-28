<p align="center">
  <img src="docs/brand/mantado-app-icon.svg" width="96" alt="Mantado icon">
</p>

<h1 align="center">Mantado</h1>

<p align="center">
  <b>Share. Remind. Tick off.</b><br>
  A self-hosted task app, on your own or together with others.<br>
  Your server, your data, works offline.
</p>

<p align="center">
  <b>English</b> · <a href="README.de.md">Deutsch</a>
</p>

Mantado keeps what needs doing in one place, whether at home, in a shared flat or in a club: who takes out the bins, what is missing from the fridge, when the car needs its inspection. Everyone has their own account, sees their own tasks and the projects they share with others, and gets reminded on the device they actually use.

It runs on your own server (a NAS, a Raspberry Pi, a small VPS or a Proxmox container is enough). There is no cloud account, no advertising and no tracking. All apps work offline and catch up when they reach the server again. The Android app can also be used completely without a server.

The interface is available in German and English.

<p align="center">
  <a href="docs/promo/mantado-en.mp4"><img src="docs/promo/mantado-en.webp" width="300" alt="Short clip: sticky notes everywhere, Mantado tidies them into one list on phone, watch, web and Linux"></a><br>
  <sub><a href="docs/promo/mantado-en.mp4">Watch with sound</a></sub>
</p>

<p align="center">
  <img src="docs/screenshots/en-hero.png" width="900" alt="Mantado in the browser and on a phone: start page with overdue tasks, today and tomorrow">
</p>

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/en-kanban.png" alt="Project as a Kanban board"></td>
    <td width="33%"><img src="docs/screenshots/en-calendar.png" alt="Calendar week"></td>
    <td width="17%"><img src="docs/screenshots/en-phone-start.png" alt="Start page on a phone, dark"></td>
    <td width="17%"><img src="docs/screenshots/en-phone-shopping.png" alt="Shopping list on a phone"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/en-watch.png" width="90%" alt="Wear OS watch: today list"></td>
    <td colspan="2" align="center"><img src="docs/screenshots/en-phone-widgets.png" alt="Android home screen widgets: today list and open tasks"></td>
  </tr>
</table>

## Features

- Tasks with subtasks, notes, due date and time, labels, comments and attachments
- Projects, private or shared with selected people, as a list or as a Kanban board, with an archive for finished ones
- Shopping lists: type item after item with suggestions from earlier trips, tap to tick off
- Inbox for quick capture, a "Today / Tomorrow" start page and a calendar
- A hint when a new task is already open, even if worded slightly differently
- Recurring tasks (daily, weekly on chosen days, monthly, yearly, counted from the due date or from completion), taking turns if you like, with dates you can skip
- Templates for whatever always goes the same way, with dates at the right distance
- Reminders with sensible defaults per person, quiet hours and weekdays, repeating until done if you like
- Postponing with a counter, so you can see what keeps getting pushed back, and a week in review without a ranking
- Bring back deleted tasks and projects for 30 days
- Assigning tasks to others, with a "Mine / Delegated" view
- Mentioning people in comments with @
- Invitation links instead of open registration
- Ten color schemes, light and dark
- Android extras: home screen widgets, quick settings tile, share to Mantado, voice input, app lock
- Wear OS app: tick off today's tasks, dictate new ones, a tile for the watch face

## Platforms

| Platform | What it is | Needs a server |
| --- | --- | --- |
| Browser (PWA) | Full app, installable, offline capable over HTTPS | yes |
| Android 10+ | Native app with local reminders, widget and sharing | no, optional |
| Wear OS 3+ | Companion for the Android app, talks only to the phone | no (uses the phone) |
| Linux (.deb) | The web app in its own window, with tray icon, autostart and desktop notifications | yes |

iPhone and iPad use the browser version, added to the home screen.

## Quick start

You need a machine with Docker and the Compose plugin.

```bash
mkdir mantado && cd mantado
```

```bash
curl -fsSLo compose.yml https://raw.githubusercontent.com/nero0345/mantado/master/deploy/portainer-stack.yml
```

```bash
curl -fsSLo .env https://raw.githubusercontent.com/nero0345/mantado/master/.env.example
```

Open `.env` and set at least `ADMIN_USERNAME`, `ADMIN_PASSWORD` (10 characters or more) and `PUBLIC_URL`. Then:

```bash
docker compose up -d
```

Mantado now runs on port 3000. Open it in the browser and sign in with the admin account. For use outside your home network, put it behind a reverse proxy with HTTPS. The [server installation guide](docs/en/server-install.md) walks through all of this.

## Documentation

**Running the server**
- [Installation and first setup](docs/en/server-install.md) (Docker, Portainer, reverse proxy, HTTPS)
- [Operation](docs/en/server-operation.md) (configuration, updates, backup and restore, logs)

**Using the apps**
- [Browser and iPhone](docs/en/browser.md)
- [Android](docs/en/android.md)
- [Wear OS watch](docs/en/watch.md)
- [Linux](docs/en/linux.md)
- [Android without a server](docs/en/local-mode.md)
- [Home Assistant and other programs](docs/en/home-assistant.md)

**Help**
- [FAQ and troubleshooting](docs/en/faq.md)
- [Reporting security problems](SECURITY.md)

**Development**
- [How to contribute](CONTRIBUTING.md)
- [Building](docs/ENTWICKLUNG.md) (German). The concept, all design decisions and the design system are documented in [docs/](docs/), also in German.

## How it works

The server is a single Docker container (Node.js, Fastify, SQLite). It stores everything in one data volume and also serves the web app. Each device keeps a full local copy of what its user may see and syncs changes in both directions. Conflicts are resolved per field, so two people editing different parts of the same task do not overwrite each other. Permissions are checked on the server only.

Browser notifications use Web Push and need no extra service; the content is end-to-end encrypted. The Android and Linux apps plan reminders themselves and fetch change notifications when they sync, so they need no push service at all.

## Status

Mantado is in daily use and under active development. Prebuilt packages for Android, the watch and Linux are on the [Releases](https://github.com/nero0345/mantado/releases) page, and the [CHANGELOG](CHANGELOG.md) lists what changed. To build it yourself, see [docs/ENTWICKLUNG.md](docs/ENTWICKLUNG.md).

## License

Mantado is free software under the [GNU Affero General Public License v3.0](LICENSE) or any later version. You may use, change and pass it on. If you run a changed version as a service for other people, you have to offer them its source code.

The watch connection of the Android app uses Google Play services, which are not free software. [NOTICE](NOTICE) grants an additional permission so that the app may still be passed on together with them.
