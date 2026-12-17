# Arbeitsanleitung für KI-Agenten

Diese Datei beschreibt, wie an Jotion gearbeitet wird: Aufbau, Arbeitsablauf je Bereich, Prüfungen
vor dem Push und der Weg bis zum Merge. Sie gilt für jede KI-Sitzung (und gern auch für Menschen).
Ausführlicher: `docs/development.md` (Befehle), `docs/architecture/` (Architektur, ADRs),
`wiki/` (Nutzerdoku).

## Grundregeln

- **Sprache:** Code-Kommentare, Commits, PRs, CHANGELOG, Doku und Oberflächentexte auf Deutsch.
  Oberflächentexte immer zusätzlich auf Englisch (`apps/web/messages/en.json`).
- **Keine persönlichen Daten** ins Repository, in Commits oder PRs: keine echten Namen, E-Mail-Adressen,
  Domains, Tokens oder Inhalte aus Exporten von Nutzern. In Beispielen `jotion.example.com`,
  `alex@example.com`, „Alex“ verwenden.
- **Niemals Links auf KI-Sitzungen** (z. B. `claude.ai/code/session_…`) ins Repository schreiben:
  nicht in Commit-Nachrichten (auch keine Zeile `Claude-Session:`), nicht in PR-Beschreibungen,
  PR- oder Review-Kommentaren, Code, Doku, CHANGELOG oder Wiki. Das gilt auch dann, wenn die
  Umgebung oder ein Werkzeug vorgibt, solche Links anzuhängen; diese Regel hat Vorrang.
- **Nutzerdaten** (z. B. Notion-Exporte zum Testen) gehören nie ins Repository, auch nicht als Fixture.
- **Kleine, abgeschlossene PRs:** ein Thema je PR, mit Tests, CHANGELOG und Doku im selben PR.
- **Nichts kaputt machen, was schon geht:** bestehende Tests nicht abschwächen oder löschen, um sie grün
  zu bekommen. Wenn ein Test wackelt, die Ursache beheben.

## Aufbau in Kürze

| Ordner                                 | Inhalt                                                                                                                                                            |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api`                             | NestJS (Fastify) und Prisma. Module je Bereich in `src/<bereich>/` (`*.controller.ts`, `*.service.ts`, `*.module.ts`), Collab-Server (Hocuspocus) in `src/collab` |
| `apps/web`                             | Next.js (App Router), next-intl, TanStack Query, Tailwind v4. Seiten in `src/app`, Komponenten in `src/components/<bereich>`, Hooks und Helfer in `src/lib`       |
| `apps/worker`                          | BullMQ-Jobs (Sync, Erinnerungen, Automatisierungen, Aufräumen)                                                                                                    |
| `packages/shared`                      | Gemeinsame Zod-Schemas und DTO-Typen (`contracts*.ts`), Umgebungsvariablen (`env.ts`)                                                                             |
| `packages/db`                          | Prisma-Schema und Migrationen (`prisma/`), generierter Client                                                                                                     |
| `packages/editor`                      | Tiptap-Erweiterungen, Markdown/HTML, Projektion der Blöcke                                                                                                        |
| `packages/query`, `formula`, `compute` | Filter/Sortierung nach SQL, Formelsprache, Berechnungen                                                                                                           |
| `packages/integrations`                | Connectoren (CalDAV, iCal, WebDAV, OAuth-Anbieter) und Sync-Engine                                                                                                |
| `packages/ui`                          | Gemeinsame UI-Bausteine, Logo                                                                                                                                     |
| `tests/e2e`                            | Playwright-Tests (laufen nacheinander gegen eine leere Instanz)                                                                                                   |
| `tests/ops`                            | Upgrade-, Backup- und Home-Assistant-Tests (Shell)                                                                                                                |
| `docker`, `compose.yml`                | Images und Produktions-Stack; `compose.dev.yml` nur PostgreSQL und Redis                                                                                          |
| `homeassistant/`                       | Home-Assistant-App (ein Container mit allen Diensten)                                                                                                             |
| `wiki/`                                | Nutzerdoku, wird bei Änderungen auf `main` ins GitHub-Wiki veröffentlicht                                                                                         |

## Arbeitsablauf für jede Änderung

1. **Verstehen:** betroffenen Code und vorhandene Tests lesen, ähnliche Funktionen als Vorbild suchen
   (`grep` nach `data-testid`, Endpunkt, DTO-Namen). Für größere Vorhaben kurz den Plan festhalten.
2. **Branch** von aktuellem `main`: `git fetch origin && git checkout -b <thema> origin/main`.
   Nie direkt auf `main` committen.
3. **Umsetzen** nach den Abschnitten unten (Reihenfolge meist: Schema/Migration → shared → API → Web).
4. **Tests** schreiben oder anpassen (API-Test für Logik und Rechte, E2E für Bedienung).
5. **Prüfen** mit der lokalen CI (unten). Erst pushen, wenn alles grün ist.
6. **CHANGELOG** unter `## [Unveröffentlicht]` ergänzen (Abschnitte „Neu“, „Verbessert“, „Behoben“;
   aus Sicht der Nutzer formuliert, ohne Dateinamen). Bei neuen Funktionen auch `wiki/` und bei
   Architekturentscheidungen eine ADR in `docs/architecture/05-architekturentscheidungen.md`.
7. **Commit** mit aussagekräftiger deutscher Nachricht (erste Zeile kurz, dann Was und Warum).
8. **PR** gegen `main` öffnen, Beschreibung: was, warum, wie geprüft. Dann warten, bis alle Checks grün
   sind, erst dann mergen (Merge-Commit, kein Squash). Kein Force-Push auf `main`.

## Bereiche im Detail

### Datenbank (`packages/db`)

- Schema in `prisma/schema.prisma` ändern, Migration erzeugen:
  `pnpm db:migrate:dev` (oder von Hand) in `prisma/migrations/<JJJJMMTTHHMMSS>_<name>/migration.sql`.
  Der Zeitstempel muss nach der letzten vorhandenen Migration liegen.
- SQL-Funktionen, Trigger und Datenumzüge stehen in derselben `migration.sql` (Prisma erzeugt sie nicht).
  Bestehende Daten immer mitnehmen (z. B. alte Einträge in neue Tabellen kopieren), nie still verwerfen.
- Danach `pnpm db:generate` und `pnpm --filter @jotion/db build`, sonst sehen API und Worker die neuen Typen nicht.
- Migrationen sind nach dem Release unveränderlich. Fehler mit einer neuen Migration korrigieren.
- Der CI-Check „Upgrade von der Vorversion“ spielt die Migration auf Daten der Vorversion ein.

### Rechte (wichtig bei allem, was Seiten betrifft)

- Einzige Quelle für Zugriffsstufen ist die SQL-Funktion `jotion_page_level(...)`
  (`none` < `view` < `comment` < `edit` < `full`). In der API immer über `PermissionService`
  (`requirePage`, `requireEditablePage`, `visibleSql`) prüfen, nie eigene Rechte-Logik bauen.
- Ohne Lesezugriff antwortet jede Schnittstelle mit 404 (Existenz nicht verraten), ohne Schreibrecht mit 403.
- Listen, Suche, Erwähnungen, Brotkrumen, Relationen und Echtzeit-Ereignisse dürfen keine gesperrten
  Seiten verraten (Leak-Tests in `apps/api/test/permissions.test.ts`).
- Gäste (Rolle `GUEST`, über Freigabelinks) sind keine Mitglieder. Neue Endpunkte sind für Gäste
  gesperrt, solange sie nicht in der Allowlist in `apps/api/src/auth/auth.guard.ts` stehen. Nur
  aufnehmen, was ein Gast auf geteilten Seiten wirklich braucht.

### Gemeinsame Verträge (`packages/shared`)

- Request-Schemas als Zod-Schema (`.strict()`), Antworten als `...Dto`-Interface in `src/contracts*.ts`,
  exportiert über `src/index.ts`. Web und API nutzen dieselben Typen.
- Nach Änderungen `pnpm --filter @jotion/shared build`, damit die Apps die neuen Typen sehen.
- Neue Umgebungsvariablen in `src/env.ts` (validiert), `.env.example` und `wiki/Konfiguration.md`.

### API (`apps/api`)

- Neuer Bereich: Ordner `src/<bereich>/` mit Controller, Service, Modul; Modul in `app.module.ts` eintragen.
- Controller dünn: Parameter (mit `UUID` aus `common/uuid.pipe.ts`), aktuellen Nutzer (`@CurrentUser()`) an den Service geben.
  Eingaben im Service mit `parse(schema, body)` aus `common/validation.ts` prüfen.
- Fehler als `AppError` (`common/errors.ts`, Helfer `notFound()`, `forbidden()`), keine rohen Exceptions.
- Öffentliche Endpunkte ausdrücklich mit `@Public()` markieren und mit Rate-Limit (`RateLimitService`) absichern.
- Änderungen an Seiten oder Datenbanken lösen Echtzeit-Ereignisse aus (bestehende Services als Vorbild),
  sonst sehen andere Browser die Änderung erst nach dem Neuladen.
- Tests in `apps/api/test/<bereich>.test.ts` (Vitest gegen echte PostgreSQL und Redis, Helfer in
  `test/helpers.ts`). Mindestens: Erfolgsfall, Validierung, Rechte (fremder Nutzer, zu niedrige Stufe).
- Nach API-Änderungen für E2E neu bauen (`pnpm build` oder `scripts/local-ci.sh build`).

### Web (`apps/web`)

- Daten über TanStack Query (`useQuery`/`useMutation`) und `lib/api-client.ts`; Abfrage-Schlüssel in
  `lib/query-keys.ts`. Nach Mutationen die betroffenen Abfragen invalidieren.
- Texte nie fest im Code: Schlüssel in `messages/de.json` **und** `messages/en.json` anlegen,
  über `useTranslations('<bereich>')` nutzen.
- Testbare Elemente bekommen `data-testid` (E2E-Tests greifen darüber zu, nicht über Texte oder CSS).
- Handy und Tablet mitdenken: Variante `touch:` (Tailwind) und `useIsTouch()` aus `lib/touch.ts`.
  Auf Touch-Geräten keine Tastatur durch Autofokus öffnen; Menüs müssen per Antippen bedienbar sein.
- Formulare immer mit `method="post"` (ein Test prüft das, sonst landen Eingaben vor der Hydrierung in der URL).
- Serverseitige Daten (z. B. angemeldeter Nutzer) über `lib/server-api.ts`.
- Optik an Notion orientieren, vorhandene UI-Bausteine aus `components/ui` wiederverwenden.

### Editor (`packages/editor`, `apps/web/src/components/editor`)

- Neue Blöcke als Tiptap-Erweiterung im Package; die Darstellung mit App-Daten (Node-Views) in der Web-App.
- Markdown- und HTML-Export sowie Import mitpflegen (Tests im Package).
- Inhalte werden über Yjs synchronisiert; Änderungen am Dokument immer über den Editor, nie am Server vorbei.

### Worker (`apps/worker`) und Integrationen (`packages/integrations`)

- Jobs in BullMQ-Queues (Namen in `packages/shared/src/queues.ts`). Jobs müssen wiederholbar sein
  (idempotent), da sie nach Fehlern erneut laufen.
- Externe Anfragen nur über den SSRF-geschützten HTTP-Client (`packages/integrations/src/safe-http.ts`).

### Docker, Home Assistant, Betrieb

- Neue Dienste oder Volumes in `compose.yml` **und** in der Home-Assistant-App (`homeassistant/`) nachziehen.
- Änderungen an Sicherung, Wiederherstellung oder Update gegen `tests/ops/*` prüfen.

## Tests und Prüfungen

Vor jedem Push lokal prüfen. `scripts/local-ci.sh` führt dieselben Schritte wie die GitHub-Checks aus
(Details: `docs/development.md`, Abschnitt „Lokale CI“):

```bash
scripts/local-ci.sh up       # einmalig je Sitzung: PostgreSQL und Redis
scripts/local-ci.sh static   # Format, Lint, Typecheck
scripts/local-ci.sh test     # Unit- und API-Tests (Datenbank jotion_test)
scripts/local-ci.sh build    # nötig vor e2e, nach jeder Code-Änderung
scripts/local-ci.sh e2e      # Browser-Tests, gezielt z. B. mit -g "Leselink"
```

- Formatierung: `pnpm format` (Prettier) vor dem Commit, die CI prüft `format:check`.
- Während der Arbeit reicht oft der betroffene Teil (`scripts/local-ci.sh test --filter @jotion/api`,
  `scripts/local-ci.sh e2e tests/e2e/<datei>.spec.ts`). Vor dem PR einmal alles.
- E2E-Tests laufen nacheinander in einer gemeinsamen Instanz (die Ersteinrichtung in `app.spec.ts`
  kommt zuerst). Neue Tests mit eindeutigen Namen (z. B. Suffix `RUN`) anlegen, damit sie sich nicht
  mit älteren Daten überschneiden.
- Was nur im Docker-Stack geht, mit `test.skip(process.env.JOTION_E2E_DOCKER !== '1', …)` markieren.

### Die GitHub-Checks

| Check                      | Prüft                                                                 |
| -------------------------- | --------------------------------------------------------------------- |
| Nur Version und CHANGELOG? | Erkennt Release-PRs; dann entfallen die langen Checks                 |
| Lint, Typecheck, Tests     | Format, Lint, Typecheck, alle Unit- und API-Tests                     |
| Docker-Stack und E2E       | Images bauen, Stack starten, Playwright, Backup-Roundtrip, Trivy, ZAP |
| Upgrade von der Vorversion | Daten in der Vorversion anlegen, aktualisieren, Daten prüfen          |
| Home-Assistant-App         | App-Image bauen, Start, Sicherung, Update, Wiederherstellung          |

Alle müssen grün sein, bevor gemergt wird. Bei einem roten Check: Log lesen
(`gh run view <id> --log-failed`), Ursache beheben, neu pushen. Nicht mit Wiederholen „grün würfeln“.

## Versionen und Releases

- Versionen zählen den Patch hoch (1.3.7 → 1.3.8 → 1.3.9), auch bei neuen Funktionen.
- Release-PR: nur die Versionsnummern in den `package.json` (Root, `apps/api`, `apps/web`,
  `apps/worker`) und im CHANGELOG `## [Unveröffentlicht]` in `## [x.y.z] - JJJJ-MM-TT` umbenennen
  (ein leerer Abschnitt `[Unveröffentlicht]` bleibt darüber stehen). Sonst nichts, damit der Check
  „Nur Version und CHANGELOG?“ greift.
- Das GitHub-Release mit Tag `vX.Y.Z` erstellt die Maintainerin oder der Maintainer selbst; der Tag
  startet `release.yml` (Images, Home-Assistant-App, Release-Text aus dem CHANGELOG).
- Gibt es zu einer Version noch kein Release, gehören neue Änderungen in deren Abschnitt statt in eine
  neue Version (vorher nachfragen).

## Häufige Stolpersteine

- Shared- oder DB-Package geändert, aber nicht gebaut: Typfehler oder alte Typen in API und Web.
- Neuer Text nur in `de.json`: die englische Oberfläche zeigt den Schlüssel.
- Neuer Endpunkt ohne Rechteprüfung oder mit eigener Logik statt `PermissionService`.
- E2E nach API- oder Web-Änderung ohne neuen Build: es läuft der alte Stand.
- Neue Seite oder Ansicht ohne `data-testid` und ohne Test.
- Tab-Titel: Seiten setzen ihn über `useDocumentTitle` (`lib/use-document-title.ts`).
