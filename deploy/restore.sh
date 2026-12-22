#!/bin/sh
# Puts a backup of deploy/backup.sh back (D-127). Run on the Docker host.
#
#   ./restore.sh /opt/mantado/backups/mantado-2026-12-06_0330.tgz
#
# Stops the container, saves the current content of the volume next to the backups
# (mantado-before-restore-<time>.tgz), replaces it with the archive and starts the container
# again. A marker file tells the server to make every device resync completely on the next
# start: changes made after the backup are gone on the server and on the devices, except changes
# a device had not sent yet, which it sends again. Devices signed in after the backup have to
# sign in again.
#
# Settings (environment or defaults below):
#   MANTADO_CONTAINER  container name (deploy/portainer-stack.yml: mantado)
#   MANTADO_VOLUME     data volume; by default the one the container has mounted at /data
#   BACKUP_DIR         where the safety copy goes
set -eu
# The safety copy holds everything, device tokens included: only root may read it (D-131).
umask 077

ARCHIVE="${1:-}"
[ -n "$ARCHIVE" ] && [ -f "$ARCHIVE" ] || { echo "Aufruf: $0 /pfad/zum/mantado-<datum>.tgz" >&2; exit 1; }
ARCHIVE="$(cd "$(dirname "$ARCHIVE")" && pwd)/$(basename "$ARCHIVE")"
CONTAINER="${MANTADO_CONTAINER:-mantado}"
VOLUME="${MANTADO_VOLUME:-$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}' "$CONTAINER")}"
BACKUP_DIR="${BACKUP_DIR:-$(dirname "$ARCHIVE")}"
[ -n "$VOLUME" ] || { echo "Kein Volume an /data von $CONTAINER gefunden; MANTADO_VOLUME setzen." >&2; exit 1; }

# The archive must contain a database, or the server would start empty.
tar tzf "$ARCHIVE" | grep -q 'family-tasks.db$' || { echo "$ARCHIVE enthält keine Mantado-Datenbank." >&2; exit 1; }

printf 'Volume %s von Container %s durch %s ersetzen? [j/N] ' "$VOLUME" "$CONTAINER" "$(basename "$ARCHIVE")"
read -r answer
case "$answer" in j|J|ja|Ja|y|Y) ;; *) echo "Abgebrochen."; exit 1 ;; esac

STAMP="$(date +%Y-%m-%d_%H%M%S)"
SAFETY="mantado-before-restore-$STAMP.tgz"
docker stop "$CONTAINER" >/dev/null
trap 'docker start "$CONTAINER" >/dev/null' EXIT
docker run --rm -v "$VOLUME":/data -v "$BACKUP_DIR":/backup -v "$(dirname "$ARCHIVE")":/restore:ro alpine sh -c "
  set -e
  (umask 077 && tar czf /backup/$SAFETY -C /data .)
  # When backup.sh last ran stays true: the archive only knows the run before itself (D-191).
  [ ! -f /data/last-backup.json ] || cp /data/last-backup.json /tmp/
  find /data -mindepth 1 -delete
  tar xzf /restore/$(basename "$ARCHIVE") -C /data
  [ ! -f /tmp/last-backup.json ] || cp /tmp/last-backup.json /data/
  touch /data/restored
  chown -R 1000:1000 /data
"
docker start "$CONTAINER" >/dev/null
trap - EXIT
echo "$(date -Iseconds) wiederhergestellt aus $ARCHIVE (vorheriger Stand: $BACKUP_DIR/$SAFETY)"
