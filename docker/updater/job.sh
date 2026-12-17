#!/usr/bin/env bash
# Ein Update aus dem Admin-Bereich (1.3.13), gestartet vom Update-Dienst (run.sh) in einem
# eigenen Container. Arbeitsverzeichnis ist der Projektordner (gleicher Pfad wie auf dem Host).
# Führt scripts/update.sh aus, schreibt Protokoll und Ergebnis für die API.
set -uo pipefail
TARGET="${1:?Version fehlt}"
DIR="${JOTION_UPDATE_DIR:-/data/update}"
LOG="$DIR/update.log"
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

status() {
  # $1 running|ok|failed, $2 Fehlermeldung (optional)
  local fin="" err=""
  [[ "$1" != running ]] && fin=",\"finishedAt\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\""
  [[ -n "${2:-}" ]] && err=",\"error\":\"$(printf '%s' "$2" | tr '"\\\n' "'/ ")\""
  printf '{"state":"%s","target":"%s","startedAt":"%s"%s%s}\n' "$1" "$TARGET" "$STARTED" "$fin" "$err" \
    > "$DIR/.status.json.tmp"
  mv "$DIR/.status.json.tmp" "$DIR/status.json"
}

[[ "$TARGET" =~ ^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$ ]] || { status failed "Ungültige Version"; exit 2; }
status running
# Dateien, die das Update anlegt oder ersetzt (z. B. .env, compose.yml), gehören danach wieder
# dem Besitzer des Projektordners und nicht root oder dem Besitzer aus dem Release-Paket
MARKER="$(mktemp)"
OWNER="$(stat -c %u:%g .)"
# Release-Pakete nicht mit den Besitzern aus dem Paket entpacken (tar als root tut das sonst)
export TAR_OPTIONS=--no-same-owner

echo "== Update auf $TARGET ($(date -u +%Y-%m-%dT%H:%M:%SZ))" >> "$LOG"
if [[ ! -f scripts/update.sh ]]; then
  echo "scripts/update.sh fehlt im Projektordner" >> "$LOG"
  status failed "scripts/update.sh fehlt im Projektordner"
  exit 1
fi
bash scripts/update.sh "$TARGET" >> "$LOG" 2>&1
code=$?
find . -xdev -cnewer "$MARKER" -exec chown -h "$OWNER" {} + 2>/dev/null || true
rm -f "$MARKER"
if [[ $code -eq 0 ]]; then
  echo "== Update abgeschlossen" >> "$LOG"
  status ok
else
  echo "== Update fehlgeschlagen (Exit $code)" >> "$LOG"
  status failed "update.sh endete mit Fehler $code. Details im Protokoll."
fi
exit $code
