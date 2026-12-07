#!/bin/sh
# Offers the Android app on the Mantado server for download and updates (D-125).
# Copies the release APK and the output-metadata.json that Gradle writes next to it into the data
# volume (/data/apps/android). The server picks it up without a restart; the apps show
# "Neue Version verfügbar" the next time they come to the front.
#
#   deploy/publish-apk.sh                        build output of this checkout
#   deploy/publish-apk.sh ~/Downloads/release    e.g. the unpacked CI artifact "mantado-android"
#
# MANTADO_CONTAINER: container name (deploy/portainer-stack.yml: mantado). For a server on another
# machine set DOCKER_HOST, e.g. DOCKER_HOST=ssh://user@host deploy/publish-apk.sh
set -eu

DIR="${1:-$(dirname "$0")/../apps/android/app/build/outputs/apk/release}"
CONTAINER="${MANTADO_CONTAINER:-mantado}"
META="$DIR/output-metadata.json"

[ -f "$META" ] || { echo "Fehlt: $META (zuerst ./gradlew :app:assembleRelease)" >&2; exit 1; }
NAME="$(sed -n 's/.*"outputFile": *"\([^"]*\.apk\)".*/\1/p' "$META" | head -n 1)"
VERSION="$(sed -n 's/.*"versionName": *"\([^"]*\)".*/\1/p' "$META" | head -n 1)"
APK="$DIR/$NAME"
[ -n "$NAME" ] && [ -f "$APK" ] || { echo "Fehlt: APK aus $META" >&2; exit 1; }

docker exec "$CONTAINER" mkdir -p /data/apps/android
# APK first: the metadata names it, so the server never points to a file that is not there yet.
docker cp "$APK" "$CONTAINER:/data/apps/android/$NAME"
docker cp "$META" "$CONTAINER:/data/apps/android/output-metadata.json"
echo "Android-App $VERSION liegt jetzt auf dem Server bereit."
