#!/usr/bin/env bash
# Lokale CI: dieselben Prüfungen wie die GitHub-Checks, nur schneller auf dem eigenen Rechner,
# damit Fehler vor dem Push auffallen. Braucht Node (siehe .nvmrc), pnpm und Docker.
#
#   scripts/local-ci.sh up            PostgreSQL und Redis starten (compose.dev.yml), Datenbanken anlegen
#   scripts/local-ci.sh static        Format, Lint, Typecheck (wie "Lint, Typecheck, Tests")
#   scripts/local-ci.sh test [args]   Unit- und Integrationstests gegen jotion_test
#   scripts/local-ci.sh build         Alles bauen (Voraussetzung für e2e)
#   scripts/local-ci.sh e2e [args]    Browser-Tests gegen frisch gestartete API, Worker und Web
#                                     (leere Datenbank); args gehen an Playwright, z. B. -g "Leselink"
#   scripts/local-ci.sh start         Nur die App mit leerer Datenbank starten (http://localhost:8080)
#   scripts/local-ci.sh stop          API, Worker, Web und Proxy beenden
#   scripts/local-ci.sh all           up, static, test, build, e2e nacheinander
#   scripts/local-ci.sh down          stop und Container von compose.dev.yml beenden
#
# Unterschiede zur CI: Die Browser-Tests laufen hier ohne Docker-Images und Caddy (ein kleiner
# Proxy ersetzt Caddy). Tests, die den Docker-Stack brauchen (Sicherheits-Header, Sicherungsdienst,
# Neustart von Containern, Radicale), überspringt Playwright hier; die CI führt sie aus.
# Logs, Dateien und Prozess-IDs liegen in .local-ci/ (nicht versioniert).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
STATE="$ROOT/.local-ci"
mkdir -p "$STATE"

COMPOSE=(docker compose -f "$ROOT/compose.dev.yml")
PG_URL="postgresql://jotion:jotion@localhost:5432"
# Nur Testwerte (wie in .github/workflows/ci.yml), keine echten Secrets
export REDIS_URL="redis://:jotion@localhost:6379"
export JOTION_MASTER_KEY="MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="
export AUTH_SECRET="ZmVkY2JhOTg3NjU0MzIxMGZlZGNiYTk4NzY1NDMyMTA="
export JOTION_PUBLIC_URL="http://localhost:8080"

log() { printf '\n== %s\n' "$*"; }
die() { echo "FEHLER: $*" >&2; exit 1; }

psql_admin() { "${COMPOSE[@]}" exec -T postgres psql -U jotion -d postgres -qtA "$@"; }

ensure_db() {
  local name="$1"
  [[ "$(psql_admin -c "SELECT 1 FROM pg_database WHERE datname = '$name'")" == 1 ]] ||
    psql_admin -c "CREATE DATABASE $name"
}

cmd_up() {
  log "PostgreSQL und Redis starten"
  "${COMPOSE[@]}" up -d --wait
  ensure_db jotion_test
  ensure_db jotion_e2e
  [[ -d node_modules ]] || pnpm install --frozen-lockfile
  pnpm db:generate >/dev/null
}

cmd_static() {
  log "Format"
  pnpm format:check
  log "Lint"
  pnpm lint
  log "Typecheck"
  pnpm typecheck
}

cmd_test() {
  # Tests leeren die Datenbank und laufen deshalb nur gegen *_test
  export DATABASE_URL="$PG_URL/jotion_test"
  log "Migrationen (jotion_test)"
  pnpm db:migrate >/dev/null
  log "Unit- und Integrationstests"
  pnpm test --concurrency=1 "$@"
}

cmd_build() {
  log "Bauen"
  pnpm build
}

# ------------------------------------------------------------------ App starten und stoppen

pidfile() { echo "$STATE/$1.pid"; }

start_bg() {
  local name="$1" dir="$2"
  shift 2
  (cd "$dir" && nohup "$@" >"$STATE/$name.log" 2>&1 & echo $! >"$(pidfile "$name")")
}

cmd_stop() {
  local name pid
  for name in proxy web worker api; do
    [[ -f "$(pidfile "$name")" ]] || continue
    pid="$(cat "$(pidfile "$name")")"
    # Ganze Prozessgruppe beenden (pnpm startet next als Kindprozess)
    pkill -TERM -P "$pid" 2>/dev/null || true
    kill "$pid" 2>/dev/null || true
    rm -f "$(pidfile "$name")"
  done
}

wait_http() {
  local url="$1" i
  for i in $(seq 1 90); do
    curl -fsS -o /dev/null "$url" 2>/dev/null && return 0
    sleep 1
  done
  return 1
}

cmd_start() {
  [[ -d apps/api/dist && -d apps/worker/dist && -d apps/web/.next ]] ||
    die "Erst bauen: scripts/local-ci.sh build"
  cmd_stop
  export DATABASE_URL="$PG_URL/jotion_e2e"
  export JOTION_FILES_DIR="$STATE/files" JOTION_BACKUP_DIR="$STATE/backups"
  export API_INTERNAL_URL="http://localhost:4000"
  # Schul-Test (school.spec.ts): Fake-WebUntis, den der Test selbst auf diesem Port startet
  export JOTION_E2E_UNTIS_PORT=5234 JOTION_SSRF_ALLOWLIST=127.0.0.1
  export JOTION_INTEGRATION_ENDPOINTS='{"webuntis":"http://127.0.0.1:5234"}'

  log "Leere Datenbank (jotion_e2e)"
  psql_admin -c "DROP DATABASE IF EXISTS jotion_e2e WITH (FORCE)"
  psql_admin -c "CREATE DATABASE jotion_e2e"
  pnpm db:migrate >/dev/null
  rm -rf "$JOTION_FILES_DIR" "$JOTION_BACKUP_DIR"
  mkdir -p "$JOTION_FILES_DIR" "$JOTION_BACKUP_DIR"
  # Anmelde- und andere Limits aus früheren Läufen leeren
  "${COMPOSE[@]}" exec -T -e REDISCLI_AUTH=jotion redis \
    sh -c "redis-cli --scan --pattern 'jotion:rl:*' | xargs -r redis-cli del" >/dev/null

  log "API, Worker, Web und Proxy starten (Logs in .local-ci/)"
  start_bg api "$ROOT/apps/api" node dist/main.js
  start_bg worker "$ROOT/apps/worker" node dist/main.js
  start_bg web "$ROOT/apps/web" pnpm exec next start -p 3000
  start_bg proxy "$ROOT" node scripts/local-proxy.mjs
  wait_http "http://localhost:8080/api/health/system" || die "API startet nicht, siehe .local-ci/api.log"
  wait_http "http://localhost:3000/login" || die "Web startet nicht, siehe .local-ci/web.log"
  echo "Läuft: http://localhost:8080"
}

cmd_e2e() {
  cmd_start
  log "Browser-Tests"
  local status=0
  pnpm exec playwright test --trace off "$@" || status=$?
  cmd_stop
  return "$status"
}

cmd_all() {
  cmd_up
  cmd_static
  cmd_test
  cmd_build
  cmd_e2e
  log "Alles grün"
}

cmd_down() {
  cmd_stop
  "${COMPOSE[@]}" down
}

case "${1:-}" in
  up | static | test | build | e2e | start | stop | all | down)
    c="$1"
    shift
    "cmd_$c" "$@"
    ;;
  *)
    sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
    exit 1
    ;;
esac
