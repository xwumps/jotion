# syntax=docker/dockerfile:1.7
# Ein Dockerfile für alle Jotion-Dienste. Targets: web, api, worker, backup, homeassistant.

# Alpine enthält bereits libssl3 (für Prisma); keine Paketinstallation nötig
ARG NODE_IMAGE=node:22-alpine

# ---------- Basis mit pnpm ----------
FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1 CI=1
RUN corepack enable
WORKDIR /repo

# ---------- Abhängigkeiten + Build ----------
# Optional: zusätzliches CA-Zertifikat für Builds hinter einem TLS-Proxy (Firma, Schule).
# Übergabe als Build-Secret "extra_ca" (siehe JOTION_BUILD_CA in .env.example).
FROM base AS build
COPY docker/with-extra-ca.sh /usr/local/bin/with-extra-ca
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/config/package.json packages/config/
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/ui/package.json packages/ui/
COPY packages/editor/package.json packages/editor/
COPY packages/query/package.json packages/query/
COPY packages/formula/package.json packages/formula/
COPY packages/compute/package.json packages/compute/
COPY packages/integrations/package.json packages/integrations/
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store --mount=type=secret,id=extra_ca,required=false \
    with-extra-ca pnpm install --frozen-lockfile
COPY . .
RUN --mount=type=secret,id=extra_ca,required=false \
    with-extra-ca sh -c 'pnpm --filter @jotion/db generate && pnpm build'
# Produktions-Abhängigkeiten pro Dienst isolieren
RUN --mount=type=cache,id=pnpm,target=/pnpm/store --mount=type=secret,id=extra_ca,required=false \
    with-extra-ca sh -c '\
      pnpm --filter @jotion/api deploy --legacy --prod /out/api && \
      pnpm --filter @jotion/worker deploy --legacy --prod /out/worker && \
      for d in api worker; do \
        (cd "$(realpath /out/$d/node_modules/@jotion/db)" && node bin/prisma.cjs generate) || exit 1; \
      done'

# ---------- Laufzeit-Basis ----------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app
# npm, npx und corepack braucht Jotion zur Laufzeit nicht; ihre Abhängigkeiten (z. B. cross-spawn)
# würden sonst Sicherheitsmeldungen im Image auslösen
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
# Signal-Weitergabe und Zombie-Reaping übernimmt `init: true` in compose.yml

# ---------- api (auch für Migrationen) ----------
FROM runtime AS api
COPY --from=build --chown=node:node /out/api ./
# Volume-Ziel vorab anlegen, damit es dem Laufzeitnutzer gehört
RUN mkdir -p /data/files /data/update && chown -R node:node /data
ENV JOTION_FILES_DIR=/data/files
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]

# ---------- worker ----------
FROM runtime AS worker
COPY --from=build --chown=node:node /out/worker ./
RUN mkdir -p /data/files /data/backups && chown -R node:node /data
ENV JOTION_FILES_DIR=/data/files
USER node
HEALTHCHECK --interval=20s --timeout=5s --start-period=20s --retries=5 \
  CMD ["node", "dist/healthcheck.js"]
CMD ["node", "dist/main.js"]

# ---------- web (Next.js standalone) ----------
FROM runtime AS web
ENV PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]

# ---------- backup (Phase 12.1) ----------
# pg_dump passend zur Postgres-Version, openssl für die Verschlüsselung der Sicherungen.
# Skripte und Migrationsliste (für die Versionsprüfung beim Wiederherstellen) liegen im Image.
FROM postgres:16-alpine AS backup
RUN --mount=type=secret,id=extra_ca,required=false \
    cp /etc/ssl/certs/ca-certificates.crt /tmp/ca.bak \
    && { [ ! -s /run/secrets/extra_ca ] || cat /run/secrets/extra_ca >> /etc/ssl/certs/ca-certificates.crt; } \
    && apk add --no-cache openssl \
    && cp /tmp/ca.bak /etc/ssl/certs/ca-certificates.crt && rm /tmp/ca.bak \
    # gosu gehört zum Postgres-Entrypoint, den der Backup-Dienst nicht nutzt
    && rm -f /usr/local/bin/gosu
COPY docker/backup/*.sh /scripts/
COPY packages/db/prisma/migrations /migrations
RUN chmod 755 /scripts/*.sh
ENTRYPOINT ["/scripts/run.sh"]

# ---------- updater (1.3.13): Updates aus dem Admin-Bereich ----------
# Docker-CLI mit Compose, dazu bash, curl, git, GNU tar und find für scripts/update.sh und
# job.sh. Läuft nur in der Compose-Installation (die Home-Assistant-App aktualisiert Home
# Assistant selbst).
FROM alpine:3 AS updater
# Optional nur für lokale Builds: anderer Alpine-Spiegel (wie bei homeassistant)
ARG ALPINE_MIRROR=""
RUN --mount=type=secret,id=extra_ca,required=false \
    cp /etc/ssl/certs/ca-certificates.crt /tmp/ca.bak \
    && { [ ! -s /run/secrets/extra_ca ] || cat /run/secrets/extra_ca >> /etc/ssl/certs/ca-certificates.crt; } \
    && { [ -z "$ALPINE_MIRROR" ] || sed -i -E "s#^https?://[^/]+(/alpine)?/#${ALPINE_MIRROR}/#" /etc/apk/repositories; } \
    && apk add --no-cache bash curl git tar findutils docker-cli docker-cli-compose \
    && cp /tmp/ca.bak /etc/ssl/certs/ca-certificates.crt && rm /tmp/ca.bak \
    # Projektordner gehört meist einem anderen Nutzer als root (git checkout im Container)
    && git config --system --add safe.directory '*' \
    && mkdir -p /data/update && chown 1000:1000 /data/update
COPY docker/updater/*.sh /scripts/
RUN chmod 755 /scripts/*.sh
ENTRYPOINT ["/scripts/run.sh"]

# ---------- homeassistant: alles in einem Container (Home-Assistant-App) ----------
# Dieselben Programmteile wie die Compose-Installation (api, worker, web, Migrationen,
# Sicherungen, Caddy mit gleicher Caddyfile), dazu Postgres 16 und Redis. s6-overlay startet
# die Dienste in der richtigen Reihenfolge und startet abgestürzte neu (homeassistant/jotion).
FROM caddy:2-alpine AS caddy
FROM postgres:16-alpine AS homeassistant
# Optional nur für lokale Builds: anderer Alpine-Spiegel (z. B. https://dl-cdn.alpinelinux.org/alpine)
ARG ALPINE_MIRROR=""
# Version der App (Release-Workflow); ein Wechsel löst beim Start eine Sicherung vor dem Update aus
ARG JOTION_VERSION=dev
RUN --mount=type=secret,id=extra_ca,required=false \
    cp /etc/ssl/certs/ca-certificates.crt /tmp/ca.bak \
    && { [ ! -s /run/secrets/extra_ca ] || cat /run/secrets/extra_ca >> /etc/ssl/certs/ca-certificates.crt; } \
    && { [ -z "$ALPINE_MIRROR" ] || sed -i -E "s#^https?://[^/]+(/alpine)?/#${ALPINE_MIRROR}/#" /etc/apk/repositories; } \
    && apk add --no-cache s6-overlay redis jq curl openssl libstdc++ \
    && cp /tmp/ca.bak /etc/ssl/certs/ca-certificates.crt && rm /tmp/ca.bak \
    # gosu gehört zum Postgres-Entrypoint, den diese App nicht nutzt
    && rm -f /usr/local/bin/gosu \
    && adduser -D -H -u 1000 -s /sbin/nologin node
COPY --from=runtime /usr/local/bin/node /usr/local/bin/node
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY --from=build --chown=node:node /out/api /app/api
COPY --from=build --chown=node:node /out/worker /app/worker
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone /app/web
COPY --from=build --chown=node:node /repo/apps/web/.next/static /app/web/apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public /app/web/apps/web/public
COPY docker/backup/*.sh /scripts/
COPY packages/db/prisma/migrations /migrations
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY homeassistant/jotion/rootfs/ /
RUN chmod 755 /scripts/*.sh /etc/jotion/*.sh
ENV NODE_ENV=production \
    JOTION_APP_VERSION=${JOTION_VERSION} \
    S6_CMD_WAIT_FOR_SERVICES_MAXTIME=0 \
    S6_BEHAVIOUR_IF_STAGE2_FAILS=2 \
    S6_SERVICES_GRACETIME=15000
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=5 \
  CMD wget -qO- http://127.0.0.1:80/healthz >/dev/null || exit 1
ENTRYPOINT ["/init"]

