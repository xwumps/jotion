#!/command/with-contenv sh
# Datenbank-Migrationen (wie der Compose-Dienst migrate). Wurde die App auf eine neue Version
# aktualisiert, wird vorher eine Sicherung mit Anlass "pre-update" angelegt (wie scripts/update.sh).
set -eu
VERSION_FILE=/data/.jotion-version
CURRENT="${JOTION_APP_VERSION:-dev}"
PREVIOUS="$(cat "$VERSION_FILE" 2>/dev/null || true)"
if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "$CURRENT" ]; then
  echo "Jotion: Update von $PREVIOUS auf $CURRENT, Sicherung vor dem Update …"
  /scripts/backup.sh pre-update
fi
cd /app/api
s6-setuidgid node node node_modules/@jotion/db/bin/prisma.cjs migrate deploy \
  --schema node_modules/@jotion/db/prisma/schema.prisma
printf '%s' "$CURRENT" > "$VERSION_FILE"
