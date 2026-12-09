#!/command/with-contenv sh
set -eu
i=0
until redis-cli -a "$REDIS_PASSWORD" --no-auth-warning ping 2>/dev/null | grep -q PONG; do
  i=$((i + 1))
  [ "$i" -lt 120 ] || { echo "Redis startet nicht" >&2; exit 1; }
  sleep 1
done
