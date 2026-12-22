#!/bin/sh
# Nightly backup of the Mantado data volume (database, attachments, offered app), run on the Docker host.
# deploy/restore.sh puts an archive back.
# Stops the container for a few seconds so database and files are consistent, then starts it again.
#
#   crontab -e
#   30 3 * * * /opt/mantado/backup.sh >> /var/log/mantado-backup.log 2>&1
#
# Settings (environment or defaults below):
#   MANTADO_CONTAINER  container name (deploy/portainer-stack.yml: mantado)
#   MANTADO_VOLUME     data volume; by default the one the container has mounted at /data
#   BACKUP_DIR         target folder (ideally on another disk or synced elsewhere)
#   KEEP_DAYS          how many daily archives to keep
set -eu
# Goes up when servers should fetch backup.sh and restore.sh again; the settings then say so (D-197).
# Keep it equal to BACKUP_SCRIPT_VERSION in apps/server/src/backup.ts.
SCRIPT_VERSION=1
# The archives hold everything, device tokens and push keys included: only root may read them (D-131).
umask 077

CONTAINER="${MANTADO_CONTAINER:-mantado}"
VOLUME="${MANTADO_VOLUME:-$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}' "$CONTAINER")}"
[ -n "$VOLUME" ] || { echo "no volume mounted at /data in $CONTAINER; set MANTADO_VOLUME" >&2; exit 1; }
BACKUP_DIR="${BACKUP_DIR:-/opt/mantado/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
STAMP="$(date +%Y-%m-%d_%H%M)"
FILE="$BACKUP_DIR/mantado-$STAMP.tgz"

docker stop "$CONTAINER" >/dev/null
# Start the app again even if the archive step fails.
trap 'docker start "$CONTAINER" >/dev/null' EXIT
docker run --rm -v "$VOLUME":/data:ro -v "$BACKUP_DIR":/backup alpine \
  sh -c "umask 077 && tar czf /backup/$(basename "$FILE") -C /data ."
# Archives from before D-131 were readable for everyone on the host.
chmod 600 "$BACKUP_DIR"/mantado-*.tgz
# Tells the server when the last backup ran; admins see it in the settings and are warned when it
# stops (D-191). Written only now, so it always stands for a finished archive.
docker run --rm -v "$VOLUME":/data -v "$BACKUP_DIR":/backup:ro alpine sh -c "
  printf '{\"at\":\"%s\",\"size_bytes\":%s,\"script_version\":%s}\n' \"\$(date -u +%Y-%m-%dT%H:%M:%SZ)\" \"\$(stat -c %s /backup/$(basename "$FILE"))\" $SCRIPT_VERSION > /data/last-backup.json &&
  chown 1000:1000 /data/last-backup.json && chmod 644 /data/last-backup.json" ||
  echo "backup is fine, but its time could not be noted for the server" >&2
docker start "$CONTAINER" >/dev/null
trap - EXIT

find "$BACKUP_DIR" -name 'mantado-*.tgz' -mtime +"$KEEP_DAYS" -delete
echo "$(date -Iseconds) backup ok: $FILE ($(du -h "$FILE" | cut -f1))"
