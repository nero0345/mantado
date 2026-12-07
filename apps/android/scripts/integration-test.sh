#!/usr/bin/env bash
# Starts a Mantado server with an empty temporary database and runs the Android integration
# tests (ServerIntegrationTest) against it. Usage: apps/android/scripts/integration-test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
root="$(cd "$here/../.." && pwd)"
data="$(mktemp -d)"
port="${MANTADO_TEST_PORT:-3997}"
password="$(head -c 18 /dev/urandom | base64 | tr -d '/+=')"

cleanup() {
  [[ -n "${server_pid:-}" ]] && kill "$server_pid" 2>/dev/null || true
  rm -rf "$data"
}
trap cleanup EXIT

(
  cd "$root/apps/server"
  DATA_DIR="$data" PORT="$port" HOST=127.0.0.1 WEB_DIR= LOG_LEVEL=warn TRUST_PROXY=false \
  ADMIN_USERNAME=admin ADMIN_PASSWORD="$password" ADMIN_DISPLAY_NAME=Admin \
  LOGIN_RATE_LIMIT_PER_MINUTE=1000 ATTACHMENT_STORAGE_GB=0.000001 exec node src/main.ts
) &
server_pid=$!

for _ in $(seq 1 50); do
  curl -fs "http://127.0.0.1:$port/api/v1/health" >/dev/null && break
  sleep 0.2
done
curl -fs "http://127.0.0.1:$port/api/v1/health" >/dev/null || { echo "Server did not start" >&2; exit 1; }

cd "$here"
MANTADO_TEST_SERVER="http://127.0.0.1:$port" MANTADO_TEST_ADMIN_PASSWORD="$password" \
  ./gradlew :app:testDebugUnitTest --tests 'org.familytasks.app.data.ServerIntegrationTest' --rerun --console=plain -q
echo "Integration tests passed."
