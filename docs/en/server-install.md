# Installing the server

[Deutsch](../de/server-installation.md) · [Back to overview](../../README.md)

The Mantado server is one Docker container. It contains the API, the database (SQLite) and the web app. All data lives in one volume.

## What you need

- A Linux machine that is always on, with Docker and the Docker Compose plugin. Docker's [installation guide](https://docs.docker.com/engine/install/) covers the common distributions. A Proxmox LXC container with Docker or a NAS with Docker support works too.
- Little CPU and memory. Disk space is mostly needed for attachments (the default limit is 10 GB).
- For use outside your home network: a domain name and a reverse proxy with HTTPS. Without HTTPS the web app works, but cannot be installed, does not work offline and gets no notifications.

The prebuilt image is for `amd64` (x86-64) and `arm64`, so it also runs on a Raspberry Pi 4 or 5 with a 64-bit system. Docker picks the right variant by itself. On a Pi it has only been started under emulation so far, not on real hardware.

## Option A: prebuilt image with Docker Compose

Create a folder and fetch the two files:

```bash
mkdir mantado && cd mantado
```

```bash
curl -fsSLo compose.yml https://raw.githubusercontent.com/nero0345/mantado/master/deploy/portainer-stack.yml
```

```bash
curl -fsSLo .env https://raw.githubusercontent.com/nero0345/mantado/master/.env.example
```

Edit `.env`. For the first start these matter:

| Variable | Value |
| --- | --- |
| `ADMIN_USERNAME` | your user name (2 to 32 characters: letters, digits, `.` `_` `-`) |
| `ADMIN_PASSWORD` | a long password, at least 10 characters |
| `ADMIN_DISPLAY_NAME` | the name others see, e.g. `Alex` |
| `PUBLIC_URL` | the address you will open Mantado under, e.g. `https://mantado.example.org` |
| `TZ` | your household's time zone, e.g. `Europe/London` |

Everything else can stay as it is; [Operation](server-operation.md#configuration) explains every setting. Start it:

```bash
docker compose up -d
```

The container is called `mantado`, its data volume `mantado-daten`.

## Option B: Portainer

In Portainer go to Stacks → Add stack:

| Field | Value |
| --- | --- |
| Name | `mantado` |
| Build method | Repository |
| Repository URL | `https://github.com/nero0345/mantado` |
| Repository reference | `refs/heads/master` |
| Compose path | `deploy/portainer-stack.yml` |
| GitOps updates | off (see [Updates](server-operation.md#updates)) |

Under "Environment variables" add the variables from the table above. Then "Deploy the stack". If `PUBLIC_URL` is missing, Portainer stops with "Bitte PUBLIC_URL setzen".

Instead of the repository you can also paste the content of `deploy/portainer-stack.yml` into the web editor.

## Option C: build the image yourself

```bash
git clone https://github.com/nero0345/mantado.git && cd mantado
```

```bash
cp .env.example .env
```

Edit `.env` as in option A, then build and start:

```bash
docker compose up -d --build
```

This uses `docker-compose.yml` in the project folder. It takes all settings from `deploy/portainer-stack.yml` and only builds the image locally, so container (`mantado`) and volume (`mantado-daten`) are named as in option A.

## First start

On the first start the server creates the database and the admin account from `ADMIN_USERNAME` and `ADMIN_PASSWORD`. Check that it is up:

```bash
docker compose ps
```

After about 15 seconds the container should be `healthy`. The log shows the migrations and the new account:

```bash
docker compose logs -f
```

If the log says `no users yet: set ADMIN_USERNAME and ADMIN_PASSWORD`, the variables were missing. Set them and restart the container with `docker compose up -d`.

Open `http://<server-ip>:3000` and sign in. The admin variables are only used while the database has no users, so you can remove the password from `.env` after the first login.

## Reverse proxy and HTTPS

Any reverse proxy works (Caddy, Traefik, nginx, Nginx Proxy Manager). Points to get right:

- The upload limit of the proxy must be at least `MAX_ATTACHMENT_MB` (default 25 MB), otherwise larger attachments fail with error 413.
- `/api/v1/events` is a Server-Sent Events stream. It must not be buffered, and the read timeout must be above 25 seconds, because that is how often the server sends a keep-alive. nginx honours the `X-Accel-Buffering: no` header the server sends; its default timeout of 60 seconds is fine.
- Leave `TRUST_PROXY=true`. The server then accepts the client address from `X-Forwarded-For` only from proxies on private addresses (same host, Docker network, home network), which the login rate limit needs.
- If the proxy runs on the same host, set `MANTADO_BIND=127.0.0.1`. Mantado is then reachable only through the proxy.

### Caddy

Caddy fetches the certificate itself and does not buffer event streams:

```text
mantado.example.org {
    reverse_proxy 127.0.0.1:3000
}
```

### Nginx Proxy Manager

Hosts → Proxy Hosts → Add Proxy Host:

| Tab | Setting |
| --- | --- |
| Details | your domain, scheme `http`, forward hostname: IP of the Docker host (or `mantado` if both containers share a Docker network), forward port `3000`, "Block Common Exploits" on |
| SSL | request a Let's Encrypt certificate, "Force SSL" and "HTTP/2 Support" on |
| Advanced | `client_max_body_size 30m;` |

The value in "Advanced" is a little above the 25 MB attachment limit, because an upload carries a few bytes of form data next to the file. "Websockets Support" is not needed.

## Checking that everything works

1. Open your HTTPS address and sign in with the admin account.
2. Settings → Notifications: switch them on and send a test message.
3. Create a task with an attachment of a few MB to check the upload limit.
4. Sign in on a second device or browser and check that a change shows up there without reloading.

## Adding people

There is no open registration. Under Settings an admin can either create accounts directly or create an invitation link. A link is valid for 72 hours and creates one account; for several people create several links. Open invitations are listed under "Invite" and can be withdrawn there.

The first account is always an admin. Admins can create further admins, reset passwords and deactivate accounts. If the only admin forgets the password, `mantado-admin` on the server helps, see [Operation](server-operation.md#forgotten-admin-password).

Next: [Operation](server-operation.md) for backups and updates, then set up the apps: [browser](browser.md), [Android](android.md), [watch](watch.md), [Linux](linux.md).
