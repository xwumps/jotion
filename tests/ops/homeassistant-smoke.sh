#!/usr/bin/env bash
# Smoke-Test der Home-Assistant-App: startet das Image wie der Supervisor (/data mit
# options.json, /share) und prüft Start, Ersteinrichtung, Seite und Datei, "Jetzt sichern",
# Neustart mit erhaltenen Daten, Sicherung vor einem Versionswechsel und Wiederherstellen.
# Aufruf: tests/ops/homeassistant-smoke.sh [image]   (Standard: jotion/homeassistant:local)
set -euo pipefail
IMAGE="${1:-jotion/homeassistant:local}"
PORT="${JOTION_HA_PORT:-8099}"
BASE="http://localhost:${PORT}"
NAME="jotion-ha-smoke-$$"
WORK="$(mktemp -d)"
JAR="$WORK/cookies"
mkdir -p "$WORK/data" "$WORK/share"

cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  # Dateien gehören Nutzern im Container: über einen Container aufräumen
  docker run --rm -v "$WORK:/w" --entrypoint sh "$IMAGE" -c 'rm -rf /w/data /w/share' >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT
fail() {
  echo "FEHLER: $*" >&2
  docker logs --tail 120 "$NAME" >&2 || true
  exit 1
}
api() { curl -fsS -b "$JAR" -c "$JAR" -H 'content-type: application/json' "$@"; }
json() { node -pe "const o=JSON.parse(require('fs').readFileSync(0));$1"; }
options() { printf '%s' "$1" > "$WORK/data/options.json"; }
start() {
  docker run -d --name "$NAME" -p "${PORT}:80" -e TZ=Europe/Berlin \
    -v "$WORK/data:/data" -v "$WORK/share:/share" "$@" "$IMAGE" >/dev/null
  for _ in $(seq 1 120); do
    if curl -fsS "$BASE/api/health/ready" >/dev/null 2>&1 && curl -fsS "$BASE/healthz" >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  fail "App startet nicht"
}
stop() { docker stop -t 30 "$NAME" >/dev/null && docker rm "$NAME" >/dev/null; }

OPTS='{"public_url":"'"$BASE"'","default_locale":"de","max_upload_mb":100,"ssrf_allowlist":[],"allowed_origins":[],"update_check":false,"backup_enabled":true,"backup_time":"03:15","backup_encrypt":true,"backup_keep_daily":7,"backup_keep_weekly":4,"backup_keep_pre_update":3,"backup_keep_manual":5,"log_level":"info"}'
options "$OPTS"

echo "Erster Start …"
start
logs() { docker logs "$NAME" 2>&1; }
grep -q "neuer Master Key erzeugt" <<<"$(logs)" || fail "Master Key wird beim ersten Start nicht angezeigt"

echo "Ersteinrichtung und Daten …"
api -X POST "$BASE/api/auth/setup" \
  -d '{"name":"HA Test","email":"ha@example.com","password":"ha-passwort-12345","workspaceName":"Zuhause"}' >/dev/null
WS="$(api "$BASE/api/auth/me" | json 'o.workspaces[0].id')"
PAGE="$(api -X POST "$BASE/api/workspaces/$WS/pages" -d '{"title":"Vor der Sicherung","scope":"TEAM"}' | json 'o.id')"
echo 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' | base64 -d > "$WORK/pixel.png"
FILE="$(curl -fsS -b "$JAR" -F "file=@$WORK/pixel.png;type=image/png" "$BASE/api/workspaces/$WS/files" | json 'o.id')"
SUM="$(curl -fsS -b "$JAR" "$BASE/api/files/$FILE" | sha256sum | cut -c1-64)"
STATUS="$(api "$BASE/api/admin/status")"
[[ "$(json 'o.deployment' <<<"$STATUS")" == "homeassistant" ]] || fail "deployment ist nicht homeassistant"
[[ "$(json 'Object.values(o.checks).every(c=>c.status==="ok")' <<<"$STATUS")" == "true" ]] || fail "Prüfungen im Admin-Bereich nicht ok: $STATUS"
curl -fsS -o /dev/null -D "$WORK/headers" "$BASE/login"
grep -qi '^content-security-policy:' "$WORK/headers" || fail "Content-Security-Policy fehlt"

echo "Jetzt sichern …"
curl -fsS -b "$JAR" -X POST "$BASE/api/admin/backups" >/dev/null
for _ in $(seq 1 60); do
  ls "$WORK/share/jotion/backups" 2>/dev/null | grep -q -- '-manual\.tar$' && break
  sleep 2
done
ARCHIVE="$(ls "$WORK/share/jotion/backups" | grep -- '-manual\.tar$' | head -1 || true)"
[[ -n "$ARCHIVE" ]] || fail "Keine Sicherung in /share/jotion/backups"
# Erst ganz lesen, dann suchen: "tar | grep -q" bricht mit pipefail ab, wenn grep vor tar fertig ist
grep -qx payload.enc <<<"$(tar -tf "$WORK/share/jotion/backups/$ARCHIVE")" || fail "Sicherung nicht verschlüsselt"

echo "Neustart mit neuer Version …"
api -X POST "$BASE/api/workspaces/$WS/pages" -d '{"title":"Nach der Sicherung","scope":"TEAM"}' >/dev/null
stop
start -e JOTION_APP_VERSION=99.0.0
grep -q -- '-pre-update\.tar$' <<<"$(ls "$WORK/share/jotion/backups")" || fail "Keine Sicherung vor dem Update"
api -X POST "$BASE/api/auth/login" -d '{"email":"ha@example.com","password":"ha-passwort-12345"}' >/dev/null
[[ "$(api "$BASE/api/pages/$PAGE" | json 'o.title')" == "Vor der Sicherung" ]] || fail "Seite nach Neustart verloren"

echo "Wiederherstellen über die Option …"
stop
options "$(node -e "const o=$OPTS;o.restore_backup='$ARCHIVE';console.log(JSON.stringify(o))")"
start -e JOTION_APP_VERSION=99.0.0
api -X POST "$BASE/api/auth/login" -d '{"email":"ha@example.com","password":"ha-passwort-12345"}' >/dev/null
TITLES="$(api "$BASE/api/workspaces/$WS/sidebar" | json 'o.team.map(p=>p.title).sort().join(",")')"
[[ "$TITLES" == "Vor der Sicherung" ]] || fail "Stand nach Wiederherstellen: $TITLES"
GOT="$(curl -fsS -b "$JAR" "$BASE/api/files/$FILE" | sha256sum | cut -c1-64)"
[[ "$GOT" == "$SUM" ]] || fail "Datei nach Wiederherstellen unterscheidet sich"
grep -q "Option restore_backup" <<<"$(logs)" || fail "Hinweis zur Option restore_backup fehlt"

echo "Home-Assistant-App: Smoke-Test erfolgreich"
