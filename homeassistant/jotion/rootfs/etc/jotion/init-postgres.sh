#!/command/with-contenv sh
# Datenbank beim ersten Start anlegen (gleiche Postgres-Version und Sprache wie bei Compose)
set -eu
PGDATA=/data/postgres
mkdir -p "$PGDATA" /var/run/postgresql
chown postgres:postgres "$PGDATA" /var/run/postgresql
chmod 700 "$PGDATA"
if [ ! -s "$PGDATA/PG_VERSION" ]; then
  echo "Jotion: Datenbank wird angelegt …"
  PWFILE="$(mktemp)"
  printf '%s' "$POSTGRES_PASSWORD" > "$PWFILE"
  chown postgres "$PWFILE"
  s6-setuidgid postgres initdb -D "$PGDATA" -U jotion --pwfile="$PWFILE" \
    --auth-local=trust --auth-host=scram-sha-256 >/dev/null
  rm -f "$PWFILE"
fi
