#!/bin/sh
# Offers the Android apps on the Mantado server for download and updates (D-125, D-144).
# Copies each release APK and the output-metadata.json describing it into the data volume:
# the phone app to /data/apps/android, the watch app to /data/apps/wear. The server picks them up
# without a restart; the phone app shows "Neue Version verfügbar" the next time it comes to the
# front and hands a newer watch app to the watch.
#
#   deploy/publish-apk.sh                        build output of this checkout (phone and watch)
#   deploy/publish-apk.sh ~/Downloads/release    a folder with the files of a GitHub release:
#                                                output-metadata.json (phone) and, since D-144,
#                                                output-metadata-wear.json (watch) with their APKs
#
# MANTADO_CONTAINER: container name (deploy/portainer-stack.yml: mantado). For a server on another
# machine set DOCKER_HOST, e.g. DOCKER_HOST=ssh://user@host deploy/publish-apk.sh
set -eu

CONTAINER="${MANTADO_CONTAINER:-mantado}"
BUILD="$(dirname "$0")/../apps/android"

# publish <platform> <metadata file>: the APK the metadata names must lie next to it.
publish() {
  META="$2"
  DIR="$(dirname "$META")"
  NAME="$(sed -n 's/.*"outputFile": *"\([^"]*\.apk\)".*/\1/p' "$META" | head -n 1)"
  VERSION="$(sed -n 's/.*"versionName": *"\([^"]*\)".*/\1/p' "$META" | head -n 1)"
  APK="$DIR/$NAME"
  [ -n "$NAME" ] && [ -f "$APK" ] || { echo "Fehlt: APK aus $META" >&2; exit 1; }
  docker exec "$CONTAINER" mkdir -p "/data/apps/$1"
  # APK first: the metadata names it, so the server never points to a file that is not there yet.
  docker cp "$APK" "$CONTAINER:/data/apps/$1/$NAME"
  docker cp "$META" "$CONTAINER:/data/apps/$1/output-metadata.json"
  echo "$3 $VERSION liegt jetzt auf dem Server bereit."
}

if [ $# -gt 0 ]; then
  PHONE_META="$1/output-metadata.json"
  WEAR_META="$1/output-metadata-wear.json"
else
  PHONE_META="$BUILD/app/build/outputs/apk/release/output-metadata.json"
  WEAR_META="$BUILD/wear/build/outputs/apk/release/output-metadata.json"
fi

[ -f "$PHONE_META" ] || [ -f "$WEAR_META" ] || {
  echo "Fehlt: $PHONE_META (zuerst ./gradlew :app:assembleRelease :wear:assembleRelease)" >&2
  exit 1
}
if [ -f "$PHONE_META" ]; then publish android "$PHONE_META" "Android-App"; fi
if [ -f "$WEAR_META" ]; then publish wear "$WEAR_META" "Uhr-App"; fi
