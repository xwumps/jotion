#!/command/with-contenv sh
# Wiederherstellen über die App-Option restore_backup (Name einer Sicherung in
# /share/jotion/backups oder "latest"). Läuft vor den Migrationen mit dem unveränderten
# Skript der Compose-Installation; danach wird die Option wieder entfernt.
set -eu
OPTIONS=/data/options.json
NAME="$( [ -f "$OPTIONS" ] && jq -r '.restore_backup // ""' "$OPTIONS" || true)"
[ -n "$NAME" ] || exit 0
echo "Jotion: Sicherung $NAME wird wiederhergestellt …"
/scripts/restore.sh "$NAME"
chown -R node:node /data/files
if [ -n "${SUPERVISOR_TOKEN:-}" ]; then
  if jq -c '{options: del(.restore_backup)}' "$OPTIONS" |
    curl -fsS -X POST -H "Authorization: Bearer $SUPERVISOR_TOKEN" \
      -H 'Content-Type: application/json' --data @- http://supervisor/addons/self/options >/dev/null; then
    echo "Jotion: Option restore_backup zurückgesetzt."
  else
    echo "WARNUNG: Option restore_backup konnte nicht zurückgesetzt werden. Bitte in den App-Einstellungen leeren, sonst wird beim nächsten Start erneut wiederhergestellt." >&2
  fi
else
  echo "WARNUNG: Keine Supervisor-Verbindung. Option restore_backup bitte von Hand leeren." >&2
fi
