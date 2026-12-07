# Linux app

[Deutsch](../de/linux.md) · [Back to overview](../../README.md)

The Linux app is the web app in its own window, with the same functions and data as in the browser, also offline. It needs a Mantado server.

What it adds compared to the browser:

- **Runs in the background:** closing the window does not quit the app, it stays in the tray. "Quit" is in the menu of the tray icon.
- **Autostart:** on the first start it adds itself to autostart and from then on starts without a window. Switch this off under Settings → Notifications → Startup.
- **Desktop notifications:** through the notification system of the desktop, reminders with "Done" and "Tomorrow". The app plans reminders itself and fetches changes by others after each sync, like the Android app. While the app is not running, they come at the next start.

## Installing

The package is for 64-bit x86 systems (Debian, Ubuntu, Linux Mint and their derivatives). The easiest way is the Mantado package source: then the app gets its updates together with the rest of the system. Add the signing key and the source once, then install:

```bash
sudo install -d -m 0755 /etc/apt/keyrings
```

```bash
wget -qO- https://nero0345.github.io/mantado/apt/mantado.gpg | sudo tee /etc/apt/keyrings/mantado.gpg > /dev/null
```

```bash
printf '%s\n' 'Types: deb' 'URIs: https://nero0345.github.io/mantado/apt' 'Suites: stable' 'Components: main' 'Architectures: amd64' 'Signed-By: /etc/apt/keyrings/mantado.gpg' | sudo tee /etc/apt/sources.list.d/mantado.sources > /dev/null
```

```bash
sudo apt update && sudo apt install mantado
```

Mantado then appears in the application menu under Office.

**Without the package source:** download the `.deb` from the [Releases](https://github.com/nero0345/mantado/releases) page (or [build it yourself](../ENTWICKLUNG.md#linux-app), German) and install it with `sudo apt install ./Mantado_1.0.0_amd64.deb`, using the file name of the version you downloaded.

On the first start the app asks for the address of the server, for example `https://mantado.example.org`, then for user name and password.

**Tray icon on GNOME:** Ubuntu shows tray icons out of the box. Plain GNOME (for example on Debian or Fedora) needs the extension "AppIndicator and KStatusNotifierItem Support" for that. Without the icon, the window can still be opened from the application menu.

## Updating

With the package source, new versions come with the normal system updates: the Update Manager on Linux Mint, the Software Updater on Ubuntu, or `sudo apt update && sudo apt upgrade`. The new version runs after Mantado is restarted ("Quit" in the tray menu, then start it again, or sign out and in). Data and sign-in stay.

Fully automatic: on Linux Mint, switch on automatic updates in the Update Manager under Edit → Preferences → Automation. Ubuntu installs only security updates on its own; this line adds Mantado:

```bash
echo 'Unattended-Upgrade::Origins-Pattern { "origin=Mantado"; };' | sudo tee /etc/apt/apt.conf.d/51mantado > /dev/null
```

Without the package source, install the newer `.deb` the same way as the first one.

## Removing

First switch off autostart in the settings (or delete `~/.config/autostart/Mantado.desktop`), then:

```bash
sudo apt remove mantado
```

To remove the package source as well:

```bash
sudo rm -f /etc/apt/sources.list.d/mantado.sources /etc/apt/keyrings/mantado.gpg /etc/apt/apt.conf.d/51mantado
```
