#!/command/with-contenv sh
# Warten, bis Postgres Verbindungen annimmt, und die Datenbank "jotion" sicherstellen
set -eu
i=0
until pg_isready -q -h 127.0.0.1 -U jotion; do
  i=$((i + 1))
  [ "$i" -lt 300 ] || { echo "Postgres startet nicht" >&2; exit 1; }
  sleep 1
done
if ! psql -h 127.0.0.1 -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'jotion'" | grep -q 1; then
  psql -h 127.0.0.1 -d postgres -qc 'CREATE DATABASE jotion'
fi
