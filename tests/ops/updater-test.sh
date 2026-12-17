#!/usr/bin/env bash
# 1.3.13: Update-Dienst (docker/updater) ohne echte Images und ohne Netz prüfen.
# Ein kleines Compose-Projekt mit dem Update-Dienst und einem Platzhalter für scripts/update.sh,
# der wie das echte Skript .env ändert und den Update-Dienst neu erstellt. Geprüft wird:
#  1. Anforderung mit Version: Update läuft in eigenem Container, übersteht das Neuerstellen
#     des Dienstes, Ergebnis ok, geänderte Dateien gehören wieder dem Besitzer des Ordners
#  2. Ungültige Versionsnummer wird verworfen (nichts wird ausgeführt)
#  3. update.sh scheitert: Ergebnis failed mit Protokoll
#  4. Update-Container verschwindet mittendrin: Ergebnis failed (unterbrochen)
#  5. Eigener Build (ohne JOTION_IMAGE_PREFIX): Dienst meldet "source", führt nichts aus
# Voraussetzung: Image jotion/updater:local (docker compose build updater) und alpine:3.22.
set -euo pipefail
IMAGE="${JOTION_UPDATER_IMAGE:-jotion/updater:local}"
PROJECT="jtupdtest$$"
DIR="$(mktemp -d)"
DC=(docker compose -p "$PROJECT" --project-directory "$DIR" -f "$DIR/compose.yml")
fail() {
  echo "FEHLER: $*" >&2
  "${DC[@]}" logs updater 2>/dev/null | tail -20 >&2 || true
  exit 1
}
cleanup() {
  docker rm -f "$PROJECT-update-job" >/dev/null 2>&1 || true
  "${DC[@]}" down -v >/dev/null 2>&1 || true
  rm -rf "$DIR" 2>/dev/null || docker run --rm -v "$DIR:/d" alpine:3.22 rm -rf /d/scripts /d/.env
  rm -rf "$DIR" 2>/dev/null || true
}
trap cleanup EXIT

mkdir -p "$DIR/scripts"
cat > "$DIR/compose.yml" <<EOF
services:
  api:
    image: alpine:3.22
    command: ['sleep', 'infinity']
    init: true
    volumes: [update_state:/data/update]
  updater:
    image: $IMAGE
    init: true
    environment:
      JOTION_WEB_UPDATE: 'true'
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - .:/jotion:ro
      - update_state:/data/update
volumes:
  update_state:
EOF
printf 'JOTION_IMAGE_PREFIX=ghcr.io/example/jotion\nJOTION_VERSION=1.0.0\n' > "$DIR/.env"
cat > "$DIR/scripts/update.sh" <<'EOF'
#!/usr/bin/env bash
# Platzhalter für das echte update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
echo "Platzhalter-Update auf $1"
[[ -f fail ]] && exit 7
sed -i "s/^JOTION_VERSION=.*/JOTION_VERSION=$1/" .env
touch neu.txt
docker compose -p "$JOTION_COMPOSE_PROJECT" up -d --force-recreate updater
sleep "$(cat wait 2>/dev/null || echo 3)"
echo "nach dem Neuerstellen weiter"
EOF
chmod +x "$DIR/scripts/update.sh"

"${DC[@]}" up -d --quiet-pull >/dev/null 2>&1 || fail "Projekt startet nicht"
in_api() { "${DC[@]}" exec -T "$@"; }
request() { in_api -u 1000 api sh -c "printf '%s' '$1' > /data/update/.request"; }
status() { in_api api cat /data/update/status.json 2>/dev/null || true; }
# wait_for <muster> [sekunden]
wait_for() {
  local i
  for ((i = 0; i < ${2:-60}; i++)); do
    if [[ "$(status)" =~ $1 ]]; then return 0; fi
    sleep 1
  done
  fail "Zustand $1 nicht erreicht (zuletzt: $(status))"
}
ready() { in_api api cat /data/update/ready.json 2>/dev/null || true; }

for ((i = 0; i < 30; i++)); do [[ "$(ready)" == *'"ready":true'* ]] && break; sleep 1; done
[[ "$(ready)" == *'"ready":true'* ]] || fail "Update-Dienst nicht bereit: $(ready)"

echo "1. Update mit Neuerstellen des Dienstes"
request 1.2.3
wait_for '"state":"ok","target":"1.2.3"'
grep -q '^JOTION_VERSION=1.2.3$' "$DIR/.env" || fail ".env nicht geändert"
in_api api grep -q 'nach dem Neuerstellen weiter' /data/update/update.log ||
  fail "Update brach beim Neuerstellen des Dienstes ab"
owner="$(stat -c %u "$DIR")"
for f in .env neu.txt; do
  [[ "$(stat -c %u "$DIR/$f")" == "$owner" ]] || fail "$f gehört nicht dem Besitzer des Ordners"
done
for ((i = 0; i < 20; i++)); do
  [[ -z "$(docker ps -aq --filter "name=^$PROJECT-update-job\$")" ]] && break
  sleep 1
done
[[ -z "$(docker ps -aq --filter "name=^$PROJECT-update-job\$")" ]] || fail "Update-Container bleibt liegen"

echo "2. Ungültige Version"
request '1.2.4; touch /jotion/boese'
sleep 6
[[ "$(status)" == *'"target":"1.2.3"'* ]] || fail "Ungültige Anforderung hat etwas ausgelöst"
[[ ! -e "$DIR/boese" ]] || fail "Befehl aus der Anforderung wurde ausgeführt"

echo "3. update.sh scheitert"
touch "$DIR/fail"
request 1.2.5
wait_for '"state":"failed","target":"1.2.5"'
[[ "$(status)" == *'Fehler 7'* ]] || fail "Fehlercode fehlt: $(status)"
in_api api grep -q 'Platzhalter-Update auf 1.2.5' /data/update/update.log || fail "Protokoll fehlt"
rm -f "$DIR/fail"

echo "4. Update-Container verschwindet mittendrin"
echo 60 > "$DIR/wait"
request 1.2.6
wait_for '"state":"running","target":"1.2.6"'
sleep 3
docker kill "$PROJECT-update-job" >/dev/null
wait_for '"state":"failed","target":"1.2.6".*unterbrochen' 30
rm -f "$DIR/wait"

echo "5. Eigener Build"
sed -i 's/^JOTION_IMAGE_PREFIX=.*/JOTION_IMAGE_PREFIX=/' "$DIR/.env"
for ((i = 0; i < 20; i++)); do [[ "$(ready)" == *'"reason":"source"'* ]] && break; sleep 1; done
[[ "$(ready)" == *'"reason":"source"'* ]] || fail "Grund source fehlt: $(ready)"
request 1.2.7
wait_for '"state":"failed","target":"1.2.7".*source' 20

echo "Update-Dienst: alle Prüfungen bestanden"
