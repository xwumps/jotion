#!/command/with-contenv sh
# Jotion als Home-Assistant-App: Einstellungen aus /data/options.json lesen, Geheimnisse beim
# ersten Start erzeugen (/data/secrets.env) und die Umgebung für alle Dienste bereitstellen.
# Die Variablen entsprechen denen der Compose-Installation (x-app-env in compose.yml).
set -eu

OPTIONS=/data/options.json
SECRETS=/data/secrets.env
ENVDIR=/run/s6/container_environment
[ -f "$OPTIONS" ] || echo '{}' > /tmp/options.json
[ -f "$OPTIONS" ] || OPTIONS=/tmp/options.json

# Option lesen; Listen werden kommagetrennt, fehlende Werte durch den Standard ersetzt
opt() {
  jq -r --arg k "$1" --arg d "${2:-}" \
    '(.[$k] // $d) | if type == "array" then join(",") else tostring end' "$OPTIONS"
}
put() { printf '%s' "$2" > "$ENVDIR/$1"; }

# ---------------------------------------------------------------- Geheimnisse
umask 077
[ -f "$SECRETS" ] || : > "$SECRETS"
secret() { sed -n "s/^$1=//p" "$SECRETS" | tail -1; }
set_secret() {
  grep -v "^$1=" "$SECRETS" > "$SECRETS.tmp" || true
  printf '%s=%s\n' "$1" "$2" >> "$SECRETS.tmp"
  mv "$SECRETS.tmp" "$SECRETS"
}
new_b64() { openssl rand -base64 32 | tr -d '\n'; }
new_hex() { openssl rand -hex 24; }

FIRST_KEY=""
[ -n "$(secret DB_PASSWORD)" ] || set_secret DB_PASSWORD "$(new_hex)"
[ -n "$(secret REDIS_PASSWORD)" ] || set_secret REDIS_PASSWORD "$(new_hex)"
[ -n "$(secret AUTH_SECRET)" ] || set_secret AUTH_SECRET "$(new_b64)"

OPT_KEY="$(opt master_key)"
STORED_KEY="$(secret MASTER_KEY)"
if [ -n "$OPT_KEY" ] && [ "$OPT_KEY" != "$STORED_KEY" ]; then
  if [ -n "$STORED_KEY" ]; then
    echo "WARNUNG: Option master_key ersetzt den bisherigen Master Key. Gespeicherte Zugangsdaten" \
      "der Integrationen bleiben nur lesbar, wenn der alte Schlüssel in master_key_previous steht." >&2
  fi
  set_secret MASTER_KEY "$OPT_KEY"
elif [ -z "$STORED_KEY" ]; then
  set_secret MASTER_KEY "$(new_b64)"
  FIRST_KEY=1
fi
umask 022

MASTER_KEY="$(secret MASTER_KEY)"
DB_PASSWORD="$(secret DB_PASSWORD)"
REDIS_PASSWORD="$(secret REDIS_PASSWORD)"

if [ -n "$FIRST_KEY" ]; then
  echo "=================================================================================="
  echo " Jotion: neuer Master Key erzeugt. Bitte sicher aufbewahren (Passwortmanager):"
  echo
  echo "   $MASTER_KEY"
  echo
  echo " Ohne ihn lassen sich Sicherungen nicht einspielen und gespeicherte Zugangsdaten von"
  echo " Integrationen nicht mehr lesen. Er steht auch in /data/secrets.env dieser App."
  echo "=================================================================================="
fi

# ---------------------------------------------------------------- Verzeichnisse
BACKUP_DIR=/share/jotion/backups
mkdir -p /data/files /data/redis /data/caddy "$BACKUP_DIR"
chown -R node:node /data/files
chown node:node "$BACKUP_DIR"
chown redis:redis /data/redis

# ---------------------------------------------------------------- Umgebung der Dienste
PUBLIC_URL="$(opt public_url 'http://homeassistant.local:8099')"
put NODE_ENV production
put LOG_LEVEL "$(opt log_level info)"
put DATABASE_URL "postgresql://jotion:${DB_PASSWORD}@127.0.0.1:5432/jotion"
put REDIS_URL "redis://:${REDIS_PASSWORD}@127.0.0.1:6379"
put JOTION_PUBLIC_URL "${PUBLIC_URL%/}"
put JOTION_DEFAULT_LOCALE "$(opt default_locale de)"
put JOTION_MASTER_KEY "$MASTER_KEY"
put JOTION_MASTER_KEY_PREVIOUS "$(opt master_key_previous)"
put AUTH_SECRET "$(secret AUTH_SECRET)"
put JOTION_MAX_UPLOAD_MB "$(opt max_upload_mb 100)"
put JOTION_SSRF_ALLOWLIST "$(opt ssrf_allowlist)"
put JOTION_ALLOWED_ORIGINS "$(opt allowed_origins)"
put JOTION_TIMEZONE "${TZ:-Europe/Berlin}"
put JOTION_GOOGLE_CLIENT_ID "$(opt google_client_id)"
put JOTION_GOOGLE_CLIENT_SECRET "$(opt google_client_secret)"
put JOTION_MICROSOFT_CLIENT_ID "$(opt microsoft_client_id)"
put JOTION_MICROSOFT_CLIENT_SECRET "$(opt microsoft_client_secret)"
put JOTION_MICROSOFT_TENANT "$(opt microsoft_tenant common)"
put JOTION_DROPBOX_CLIENT_ID "$(opt dropbox_client_id)"
put JOTION_DROPBOX_CLIENT_SECRET "$(opt dropbox_client_secret)"
put JOTION_METRICS_TOKEN "$(opt metrics_token)"
put JOTION_UPDATE_CHECK "$(opt update_check true)"
put JOTION_FILES_DIR /data/files
put JOTION_BACKUP_DIR "$BACKUP_DIR"
put JOTION_DEPLOYMENT homeassistant
put API_INTERNAL_URL http://127.0.0.1:4000
# Caddy: dieselbe Caddyfile wie bei Compose, Dienste im selben Container
put JOTION_SITE_ADDRESS :80
put JOTION_API_UPSTREAM 127.0.0.1:4000
put JOTION_WEB_UPSTREAM 127.0.0.1:3000
# Interne Dienste und Sicherungen (wie der Compose-Dienst backup)
put POSTGRES_PASSWORD "$DB_PASSWORD"
put REDIS_PASSWORD "$REDIS_PASSWORD"
put PGHOST 127.0.0.1
put PGUSER jotion
put PGPASSWORD "$DB_PASSWORD"
put PGDATABASE jotion
put BACKUP_DIR "$BACKUP_DIR"
put FILES_DIR /data/files
put BACKUP_ENABLED "$(opt backup_enabled true)"
put BACKUP_TIME "$(opt backup_time 03:15)"
put BACKUP_ENCRYPT "$(opt backup_encrypt true)"
put BACKUP_KEEP_DAILY "$(opt backup_keep_daily 7)"
put BACKUP_KEEP_WEEKLY "$(opt backup_keep_weekly 4)"
put BACKUP_KEEP_PRE_UPDATE "$(opt backup_keep_pre_update 3)"
put BACKUP_KEEP_MANUAL "$(opt backup_keep_manual 5)"

echo "Jotion: Adresse ${PUBLIC_URL%/}, Sicherungen in $BACKUP_DIR"
