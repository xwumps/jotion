#!/bin/sh
# Update-Dienst (1.3.13): führt Updates aus, die ein Admin im Admin-Bereich anfordert.
#
# Die API legt die Datei .request mit der Zielversion im Volume /data/update ab. Dieser Dienst
# startet dann scripts/update.sh in einem eigenen, kurzlebigen Container (job.sh), weil das
# Update auch diesen Dienst neu erstellt und ein Update in ihm selbst dabei abbrechen würde.
#
# Der Dienst braucht den Docker-Socket und den Projektordner (compose.yml, .env). Er nimmt nur
# Versionsnummern der Form 1.2.3 an und führt sonst nichts aus, was von außen kommt.
# Zustand für die API: ready.json (Lebenszeichen, alle paar Sekunden), status.json (letztes Update).
set -eu
DIR="${JOTION_UPDATE_DIR:-/data/update}"
PROJECT_MOUNT="${JOTION_PROJECT_MOUNT:-/jotion}"
INTERVAL="${JOTION_UPDATER_INTERVAL:-3}"
SELF="${JOTION_UPDATER_SELF:-$(hostname)}"

mkdir -p "$DIR"
# Die API (Nutzer node, UID 1000) legt hier Anforderungen ab
chown 1000:1000 "$DIR" 2>/dev/null || true
chmod 755 "$DIR"

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
env_value() { sed -n "s/^$1=//p" "$PROJECT_MOUNT/.env" 2>/dev/null | tail -1 | tr -d "\"'\r"; }

# Atomar schreiben, damit die API nie eine halbe Datei liest
write_json() {
  printf '%s\n' "$2" > "$DIR/.$1.tmp"
  mv "$DIR/.$1.tmp" "$DIR/$1"
}

# Angaben über diesen Container: Projektname, Pfad des Projektordners auf dem Host, Volume
inspect() {
  docker inspect -f "$1" "$SELF" 2>/dev/null || true
}

job_running() { [ -n "$(docker ps -q --filter "name=^${JOB}\$" 2>/dev/null)" ]; }

# Version 1.2.3 (nichts anderes kommt in einen Befehl)
valid_version() { printf '%s' "$1" | grep -Eq '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$'; }

# fail_status <version> <meldung> [startzeit]
fail_status() {
  write_json status.json "{\"state\":\"failed\",\"target\":\"$1\",\"startedAt\":\"${3:-$(now)}\",\"finishedAt\":\"$(now)\",\"error\":\"$2\"}"
}

PROJECT="$(inspect '{{ index .Config.Labels "com.docker.compose.project" }}')"
HOST_DIR="$(inspect "{{ range .Mounts }}{{ if eq .Destination \"$PROJECT_MOUNT\" }}{{ .Source }}{{ end }}{{ end }}")"
VOLUME="$(inspect "{{ range .Mounts }}{{ if eq .Destination \"$DIR\" }}{{ .Name }}{{ end }}{{ end }}")"
SOCKET="$(inspect '{{ range .Mounts }}{{ if eq .Destination "/var/run/docker.sock" }}{{ .Source }}{{ end }}{{ end }}')"
IMAGE="$(inspect '{{ .Image }}')"
PROJECT="${PROJECT:-jotion}"
JOB="${PROJECT}-update-job"

echo "Update-Dienst bereit (Projekt ${PROJECT}, Ordner ${HOST_DIR:-?})"
while true; do
  # Grund, falls Updates aus dem Admin-Bereich nicht gehen: aus, eigener Build, Docker fehlt
  reason=""
  if [ "${JOTION_WEB_UPDATE:-true}" != "true" ]; then
    reason="disabled"
  elif ! docker version >/dev/null 2>&1 || [ -z "$HOST_DIR" ] || [ -z "$IMAGE" ]; then
    reason="docker"
  elif [ -z "$(env_value JOTION_IMAGE_PREFIX)" ]; then
    reason="source"
  fi
  if [ -n "$reason" ]; then
    write_json ready.json "{\"at\":\"$(now)\",\"ready\":false,\"reason\":\"$reason\"}"
  else
    write_json ready.json "{\"at\":\"$(now)\",\"ready\":true}"
  fi

  # Update lief, aber der Container ist weg (z. B. Neustart des Servers mittendrin)
  if grep -q '"state":"running"' "$DIR/status.json" 2>/dev/null && ! job_running; then
    target="$(sed -n 's/.*"target":"\([0-9.]*\)".*/\1/p' "$DIR/status.json")"
    started="$(sed -n 's/.*"startedAt":"\([0-9TZ:-]*\)".*/\1/p' "$DIR/status.json")"
    fail_status "$target" "Das Update wurde unterbrochen. Details im Protokoll." "$started"
  fi

  if [ -f "$DIR/.request" ]; then
    target="$(head -c 32 "$DIR/.request" | tr -d ' \r\n')"
    rm -f "$DIR/.request"
    if ! valid_version "$target"; then
      echo "Anforderung mit ungültiger Version verworfen" >&2
    elif [ -n "$reason" ]; then
      fail_status "$target" "Update aus dem Admin-Bereich ist nicht möglich ($reason)."
    elif job_running; then
      echo "Update läuft bereits, Anforderung verworfen" >&2
    else
      echo "Update auf ${target} wird gestartet"
      : > "$DIR/update.log"
      write_json status.json "{\"state\":\"running\",\"target\":\"$target\",\"startedAt\":\"$(now)\"}"
      # Projektordner unter demselben Pfad wie auf dem Host: relative Pfade in compose.yml
      # (z. B. ./docker/Caddyfile) löst Docker auf dem Host auf
      if ! docker run -d --rm --name "$JOB" \
        --entrypoint /scripts/job.sh \
        -v "${SOCKET:-/var/run/docker.sock}:/var/run/docker.sock" \
        -v "$HOST_DIR:$HOST_DIR" \
        -v "$VOLUME:$DIR" \
        -w "$HOST_DIR" \
        -e JOTION_COMPOSE_PROJECT="$PROJECT" \
        -e JOTION_UPDATE_DIR="$DIR" \
        "$IMAGE" "$target" >/dev/null 2>>"$DIR/update.log"; then
        fail_status "$target" "Der Update-Container ließ sich nicht starten. Details im Protokoll."
      fi
    fi
  fi
  sleep "$INTERVAL"
done
