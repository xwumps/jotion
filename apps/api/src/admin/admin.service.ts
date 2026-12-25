import { open, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import {
  compareVersions,
  createServerInviteSchema,
  runCheck,
  startAdminUpdateSchema,
  updateAdminSettingsSchema,
  updateAdminUserSchema,
  WORKER_HEARTBEAT_KEY,
  isHeartbeatFresh,
  parseHeartbeat,
  type AdminBackupDto,
  type AdminSettingsDto,
  type AdminStatusDto,
  type AdminUpdaterDto,
  type AdminUserDto,
  type ServerInviteDto,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { AppError, forbidden, notFound } from '../common/errors';
import { registrationMode, setRegistrationMode } from '../common/instance-settings';
import type { AuthUser } from '../common/request-context';
import { RateLimitService } from '../common/rate-limit.service';
import { parse } from '../common/validation';
import { SERVER_ENV } from '../config/config.module';
import { generateToken, hashToken } from '../common/tokens';
import { AccountDeletionService, createPersonalWorkspace } from '../auth/account-deletion.service';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';
import { API_VERSION } from '../version';

const ARCHIVE = /^jotion-(\d{8})-(\d{6})-([a-z-]+)\.tar$/;
const started = Date.now();
const UPDATE_KEY = 'jotion:update-check';
/** 1.3.13: Lebenszeichen des Update-Dienstes gilt so lange (er schreibt alle paar Sekunden) */
const UPDATER_FRESH_MS = 30_000;
const UPDATER_REASONS = ['disabled', 'source', 'docker'] as const;
/** So viele Zeilen des Update-Protokolls zeigt der Admin-Bereich */
const UPDATE_LOG_LINES = 40;

type LatestRelease = { latest: string; url: string };
const withAvailable = (info: LatestRelease | null) =>
  info && { ...info, available: compareVersions(info.latest, API_VERSION) > 0 };

/** Versionsvergleich liegt in @jotion/shared (auch für die Oberfläche) */
export { compareVersions };

/**
 * Phase 12: Admin-Bereich für Instanz-Admins: Zustand des Servers, Sicherungen (Liste, jetzt
 * sichern), Konten (sperren, Admin-Recht). Nie über API-Tokens erreichbar (Guard).
 */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly deletion: AccountDeletionService,
    private readonly rateLimit: RateLimitService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  requireAdmin(user: AuthUser): void {
    if (!user.isAdmin || user.tokenScope) throw forbidden('Nur für Admins dieser Jotion-Instanz');
  }

  async status(user: AuthUser): Promise<AdminStatusDto> {
    this.requireAdmin(user);
    const [database, redis, worker] = await Promise.all([
      runCheck(() => this.prisma.ping()),
      runCheck(() => this.redis.ping()),
      runCheck(async () => {
        const hb = parseHeartbeat(await this.redis.client.get(WORKER_HEARTBEAT_KEY));
        if (!isHeartbeatFresh(hb)) throw new Error('Kein aktueller Heartbeat');
      }),
    ]);
    const db = this.prisma.client;
    const [users, workspaces, pages, databases, files, sizes] = await Promise.all([
      db.user.count({ where: { isGuest: false } }),
      db.workspace.count(),
      db.page.count({ where: { deletedAt: null, kind: 'PAGE' } }),
      db.page.count({ where: { deletedAt: null, kind: 'DATABASE' } }),
      db.file.aggregate({ _count: true, _sum: { size: true } }),
      db.$queryRaw<{ bytes: bigint }[]>`SELECT pg_database_size(current_database()) AS bytes`,
    ]);
    return {
      version: API_VERSION,
      deployment: this.env.JOTION_DEPLOYMENT,
      update: await this.updateInfo(),
      updateCheck: this.env.JOTION_UPDATE_CHECK,
      uptimeSeconds: Math.round((Date.now() - started) / 1000),
      checks: { database, redis, worker },
      counts: { users, workspaces, pages, databases, files: files._count },
      storage: { filesBytes: files._sum.size ?? 0, databaseBytes: Number(sizes[0]?.bytes ?? 0) },
      backups: await this.backups(),
      updater: await this.updater(),
    };
  }

  /**
   * Phase 12.2: neuestes Release bei GitHub, von selbst höchstens einmal am Tag abgefragt (Ergebnis
   * in Redis) und nur, wenn ein Admin den Bereich öffnet. Sofort geht es mit `checkUpdate`.
   */
  private async updateInfo(): Promise<AdminStatusDto['update']> {
    if (!this.env.JOTION_UPDATE_CHECK) return null;
    const cached = await this.redis.client.get(UPDATE_KEY);
    if (cached !== null) return withAvailable(JSON.parse(cached) as LatestRelease | null);
    const info = await this.fetchLatest();
    await this.rememberLatest(info);
    return withAvailable(info);
  }

  /** "Nach Updates suchen": fragt GitHub sofort, ohne auf die tägliche Prüfung zu warten. */
  async checkUpdate(user: AuthUser): Promise<NonNullable<AdminStatusDto['update']>> {
    this.requireAdmin(user);
    if (!this.env.JOTION_UPDATE_CHECK) {
      throw new AppError('conflict', 'Die Update-Prüfung ist abgeschaltet');
    }
    // GitHub erlaubt ohne Anmeldung 60 Abfragen je Stunde und Adresse
    await this.rateLimit.hit('update-check', 20, 60 * 60);
    const info = await this.fetchLatest();
    // Fehlschlag nicht merken: Ein schon bekanntes Release soll stehen bleiben
    if (!info) {
      throw new AppError('conflict', 'GitHub ist gerade nicht erreichbar. Bitte später versuchen.');
    }
    await this.rememberLatest(info);
    return withAvailable(info)!;
  }

  /**
   * Neuestes Release bei GitHub. Gesendet wird nur die Anfrage selbst. Die API erlaubt 60 Abfragen
   * je Stunde für den ganzen Internetanschluss (andere Programme zählen mit). Ist das aufgebraucht,
   * nennt die Weiterleitung der Release-Seite die Version, dort gilt dieses Limit nicht.
   */
  private async fetchLatest(): Promise<LatestRelease | null> {
    return (await this.latestFromApi()) ?? (await this.latestFromRedirect());
  }

  private async latestFromApi(): Promise<LatestRelease | null> {
    try {
      const res = await fetch(
        `https://api.github.com/repos/${this.env.JOTION_UPDATE_REPO}/releases/latest`,
        {
          headers: { accept: 'application/vnd.github+json', 'user-agent': 'jotion-update-check' },
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!res.ok) return null;
      const body = (await res.json()) as { tag_name?: string; html_url?: string };
      const latest = String(body.tag_name ?? '').replace(/^v/, '');
      return /^\d+\.\d+\.\d+$/.test(latest) ? { latest, url: String(body.html_url ?? '') } : null;
    } catch {
      return null;
    }
  }

  private async latestFromRedirect(): Promise<LatestRelease | null> {
    const page = `https://github.com/${this.env.JOTION_UPDATE_REPO}/releases`;
    try {
      const res = await fetch(`${page}/latest`, {
        method: 'HEAD',
        redirect: 'manual',
        headers: { 'user-agent': 'jotion-update-check' },
        signal: AbortSignal.timeout(5000),
      });
      const latest = /\/releases\/tag\/v?(\d+\.\d+\.\d+)$/.exec(
        res.headers.get('location') ?? '',
      )?.[1];
      return latest ? { latest, url: `${page}/tag/v${latest}` } : null;
    } catch {
      return null;
    }
  }

  /** Fehlschläge nur 6 Stunden merken, damit ein neues Release bald auftaucht */
  private async rememberLatest(info: LatestRelease | null): Promise<void> {
    await this.redis.client.set(UPDATE_KEY, JSON.stringify(info), 'EX', info ? 86_400 : 21_600);
  }

  private async backups(): Promise<AdminStatusDto['backups']> {
    const dir = this.env.JOTION_BACKUP_DIR;
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      return { available: false, last: null, requested: false, list: [] };
    }
    const list: AdminBackupDto[] = [];
    for (const name of names) {
      const m = ARCHIVE.exec(name);
      if (!m) continue;
      const s = await stat(join(dir, name)).catch(() => null);
      if (!s) continue;
      const d = m[1]!;
      const t = m[2]!;
      list.push({
        name,
        size: s.size,
        createdAt: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4)}Z`,
        trigger: m[3]!,
      });
    }
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    let last: AdminStatusDto['backups']['last'] = null;
    try {
      const st = JSON.parse(await readFile(join(dir, 'status.json'), 'utf8')) as {
        lastRun: string;
        ok: boolean;
        file?: string;
        error?: string;
      };
      last = { at: st.lastRun, ok: st.ok, file: st.file, error: st.error };
    } catch {
      /* noch keine Sicherung */
    }
    const requested = await stat(join(dir, '.request')).then(
      () => true,
      () => false,
    );
    return { available: true, last, requested, list };
  }

  /**
   * 1.3.13: Zustand des Update-Dienstes (Lebenszeichen ready.json), des letzten Updates
   * (status.json) und das Ende des Protokolls. Alles im Volume, das API und Dienst teilen.
   */
  private async updater(): Promise<AdminUpdaterDto> {
    const none: AdminUpdaterDto = {
      available: false,
      reason: 'missing',
      requested: false,
      job: null,
      log: [],
    };
    if (this.env.JOTION_DEPLOYMENT === 'homeassistant') return { ...none, reason: 'homeassistant' };
    const dir = this.env.JOTION_UPDATE_DIR;
    const ready = await readJson<{ at?: string; ready?: boolean; reason?: string }>(
      join(dir, 'ready.json'),
    );
    const fresh = !!ready?.at && Date.now() - Date.parse(ready.at) < UPDATER_FRESH_MS;
    let reason: AdminUpdaterDto['reason'] = null;
    if (!fresh) reason = 'missing';
    else if (!ready?.ready) {
      reason = UPDATER_REASONS.find((r) => r === ready?.reason) ?? 'docker';
    }
    const st = await readJson<{
      state?: string;
      target?: string;
      startedAt?: string;
      finishedAt?: string;
      error?: string;
    }>(join(dir, 'status.json'));
    const job: AdminUpdaterDto['job'] =
      st && (st.state === 'running' || st.state === 'ok' || st.state === 'failed')
        ? {
            state: st.state,
            target: String(st.target ?? ''),
            startedAt: String(st.startedAt ?? ''),
            finishedAt: st.finishedAt ?? null,
            error: st.error ?? null,
          }
        : null;
    const requested = await stat(join(dir, '.request')).then(
      () => true,
      () => false,
    );
    return {
      available: reason === null,
      reason,
      requested,
      job,
      log: await tailLines(join(dir, 'update.log'), UPDATE_LOG_LINES),
    };
  }

  /**
   * 1.3.13: Update anfordern. Der Update-Dienst übernimmt die Datei .request (nur die
   * Versionsnummer) und startet scripts/update.sh mit Sicherung vorher. Nur vorwärts, weil
   * Migrationen nicht zurückgehen.
   */
  async startUpdate(user: AuthUser, body: unknown): Promise<{ requested: true; version: string }> {
    this.requireAdmin(user);
    const input = parse(startAdminUpdateSchema, body ?? {});
    const updater = await this.updater();
    if (!updater.available) {
      throw new AppError('conflict', 'Der Update-Dienst ist nicht verfügbar');
    }
    if (updater.requested || updater.job?.state === 'running') {
      throw new AppError('conflict', 'Ein Update läuft bereits');
    }
    const version = input.version ?? (await this.updateInfo())?.latest;
    if (!version) {
      throw new AppError('conflict', 'Keine neue Version bekannt (Update-Prüfung aus?)');
    }
    if (compareVersions(version, API_VERSION) <= 0) {
      throw new AppError(
        'validation_failed',
        `Version ${version} ist nicht neuer als ${API_VERSION}`,
      );
    }
    try {
      await writeFile(join(this.env.JOTION_UPDATE_DIR, '.request'), version);
    } catch {
      throw new AppError('conflict', 'Das Update-Verzeichnis ist nicht beschreibbar');
    }
    return { requested: true, version };
  }

  /** Sicherung anfordern: der Backup-Dienst prüft alle 10 Sekunden auf die Datei. */
  async requestBackup(user: AuthUser): Promise<{ requested: true }> {
    this.requireAdmin(user);
    try {
      await writeFile(join(this.env.JOTION_BACKUP_DIR, '.request'), new Date().toISOString());
    } catch {
      throw new AppError(
        'conflict',
        'Das Sicherungsverzeichnis ist nicht verfügbar (Backup-Dienst eingerichtet?)',
      );
    }
    return { requested: true };
  }

  async users(user: AuthUser): Promise<AdminUserDto[]> {
    this.requireAdmin(user);
    const rows = await this.prisma.client.user.findMany({
      where: { deletedAt: null, isGuest: false },
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { memberships: true } } },
    });
    const seen = await this.prisma.client.$queryRaw<{ user_id: string; at: Date }[]>`
      SELECT user_id::text, max(last_seen_at) AS at FROM sessions GROUP BY user_id`;
    const lastSeen = new Map(seen.map((s) => [s.user_id, s.at]));
    // Wartende Konten zuerst, sonst nach Anlage
    rows.sort((a, b) => Number(!!a.approvedAt) - Number(!!b.approvedAt));
    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      isAdmin: u.isAdmin,
      disabled: !!u.disabledAt,
      pending: !u.approvedAt,
      createdAt: u.createdAt.toISOString(),
      lastSeenAt: lastSeen.get(u.id)?.toISOString() ?? null,
      workspaces: u._count.memberships,
    }));
  }

  async updateUser(user: AuthUser, id: string, body: unknown): Promise<AdminUserDto> {
    this.requireAdmin(user);
    const input = parse(updateAdminUserSchema, body);
    const target = await this.prisma.client.user.findUnique({ where: { id } });
    if (!target || target.isGuest) throw notFound('Konto');
    if (id === user.id && (input.isAdmin === false || input.disabled === true))
      throw new AppError(
        'validation_failed',
        'Das eigene Konto lässt sich nicht sperren oder herabstufen',
      );
    await this.prisma.client.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          ...(input.isAdmin !== undefined ? { isAdmin: input.isAdmin } : {}),
          ...(input.disabled !== undefined
            ? { disabledAt: input.disabled ? new Date() : null }
            : {}),
        },
      });
      // Gesperrt: alle Sitzungen und Tokens sofort ungültig
      if (input.disabled) {
        await tx.session.deleteMany({ where: { userId: id } });
        await tx.apiToken.deleteMany({ where: { userId: id } });
      }
      if (
        (await tx.user.count({ where: { isAdmin: true, disabledAt: null, deletedAt: null } })) === 0
      )
        throw new AppError('validation_failed', 'Es muss mindestens einen aktiven Admin geben');
    });
    return (await this.users(user)).find((u) => u.id === id)!;
  }

  /**
   * 1.2: Konto freischalten. Es bekommt einen eigenen Workspace als Owner, wie bei der
   * Ersteinrichtung; weitere Workspaces kann es selbst anlegen.
   */
  async approveUser(user: AuthUser, id: string): Promise<AdminUserDto> {
    this.requireAdmin(user);
    await this.prisma.client.$transaction(async (tx) => {
      const rows = await tx.user.updateManyAndReturn({
        where: { id, approvedAt: null },
        data: { approvedAt: new Date() },
      });
      const target = rows[0];
      if (!target) {
        if (!(await tx.user.findUnique({ where: { id } }))) throw notFound('Konto');
        return; // schon freigeschaltet
      }
      await createPersonalWorkspace(tx, target, this.env.JOTION_DEFAULT_LOCALE);
    });
    return (await this.users(user)).find((u) => u.id === id)!;
  }

  /**
   * 1.2: Registrierung ablehnen (wartendes Konto wird ganz entfernt).
   * 1.3.6: Freigeschaltete Konten werden gelöscht wie über „Konto löschen“.
   */
  async deleteUser(user: AuthUser, id: string): Promise<void> {
    this.requireAdmin(user);
    if (id === user.id)
      throw new AppError(
        'validation_failed',
        'Das eigene Konto löschst du unter Einstellungen › Mein Konto',
      );
    const { count } = await this.prisma.client.user.deleteMany({ where: { id, approvedAt: null } });
    if (count) return;
    await this.deletion.delete(id, user.id);
  }

  // ---------------------------------------------------------------- Server-Einladungen

  async invites(user: AuthUser): Promise<ServerInviteDto[]> {
    this.requireAdmin(user);
    const rows = await this.prisma.client.serverInvite.findMany({
      where: { revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.filter((i) => i.uses < i.maxUses).map(toInviteDto);
  }

  async createInvite(user: AuthUser, body: unknown): Promise<ServerInviteDto> {
    this.requireAdmin(user);
    const input = parse(createServerInviteSchema, body);
    const token = generateToken();
    const inv = await this.prisma.client.serverInvite.create({
      data: {
        tokenHash: hashToken(token),
        note: input.note || null,
        maxUses: input.maxUses,
        createdById: user.id,
        expiresAt: new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000),
      },
    });
    const url = new URL(`/signup?code=${token}`, this.env.JOTION_PUBLIC_URL).toString();
    return { ...toInviteDto(inv), url };
  }

  async revokeInvite(user: AuthUser, id: string): Promise<void> {
    this.requireAdmin(user);
    const { count } = await this.prisma.client.serverInvite.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!count) throw notFound('Einladungslink');
  }

  async settings(user: AuthUser): Promise<AdminSettingsDto> {
    this.requireAdmin(user);
    return { registration: await registrationMode(this.prisma) };
  }

  async updateSettings(user: AuthUser, body: unknown): Promise<AdminSettingsDto> {
    this.requireAdmin(user);
    const input = parse(updateAdminSettingsSchema, body);
    await setRegistrationMode(this.prisma, input.registration);
    return this.settings(user);
  }

  // ---------------------------------------------------------------- Metriken

  /** Prometheus-Textformat; nur mit JOTION_METRICS_TOKEN (sonst 404). */
  async metrics(authorization: string | undefined): Promise<string> {
    const token = this.env.JOTION_METRICS_TOKEN;
    if (!token) throw notFound('Seite');
    if (authorization !== `Bearer ${token}`) throw new AppError('unauthenticated', 'Token fehlt');
    const db = this.prisma.client;
    const [users, active, pages, rows, files, connections, failedRuns, sessions] =
      await Promise.all([
        db.user.count({ where: { disabledAt: null, isGuest: false } }),
        db.session.count({ where: { lastSeenAt: { gt: new Date(Date.now() - 86_400_000) } } }),
        db.page.count({ where: { deletedAt: null, kind: { in: ['PAGE', 'DATABASE'] } } }),
        db.page.count({ where: { deletedAt: null, kind: 'DATABASE_ROW' } }),
        db.file.aggregate({ _sum: { size: true }, _count: true }),
        db.integrationConnection.groupBy({ by: ['status'], _count: true }),
        db.syncRun.count({
          where: { status: 'failed', startedAt: { gt: new Date(Date.now() - 86_400_000) } },
        }),
        db.session.count(),
      ]);
    const backups = await this.backups();
    const lastOk = backups.last?.ok && backups.last.at ? Date.parse(backups.last.at) / 1000 : 0;
    const lines = [
      ['jotion_info', 'Version', 'gauge', `jotion_info{version="${API_VERSION}"} 1`],
      [
        'jotion_uptime_seconds',
        'Laufzeit der API',
        'gauge',
        `jotion_uptime_seconds ${Math.round((Date.now() - started) / 1000)}`,
      ],
      ['jotion_users', 'Aktive Konten', 'gauge', `jotion_users ${users}`],
      ['jotion_sessions', 'Sitzungen', 'gauge', `jotion_sessions ${sessions}`],
      [
        'jotion_sessions_active_24h',
        'In den letzten 24 h aktive Sitzungen',
        'gauge',
        `jotion_sessions_active_24h ${active}`,
      ],
      ['jotion_pages', 'Seiten und Datenbanken', 'gauge', `jotion_pages ${pages}`],
      ['jotion_database_rows', 'Datenbankzeilen', 'gauge', `jotion_database_rows ${rows}`],
      ['jotion_files', 'Dateien', 'gauge', `jotion_files ${files._count}`],
      [
        'jotion_files_bytes',
        'Größe der Dateien',
        'gauge',
        `jotion_files_bytes ${files._sum.size ?? 0}`,
      ],
      [
        'jotion_integration_connections',
        'Verbindungen nach Status',
        'gauge',
        connections
          .map((c) => `jotion_integration_connections{status="${c.status}"} ${c._count}`)
          .join('\n') || 'jotion_integration_connections{status="active"} 0',
      ],
      [
        'jotion_sync_runs_failed_24h',
        'Fehlgeschlagene Sync-Läufe (24 h)',
        'gauge',
        `jotion_sync_runs_failed_24h ${failedRuns}`,
      ],
      [
        'jotion_backup_last_success_timestamp',
        'Letzte erfolgreiche Sicherung (Unix-Zeit)',
        'gauge',
        `jotion_backup_last_success_timestamp ${Math.round(lastOk)}`,
      ],
      [
        'jotion_backups',
        'Vorhandene Sicherungen',
        'gauge',
        `jotion_backups ${backups.list.length}`,
      ],
    ];
    return `${lines.map(([name, help, type, value]) => `# HELP ${name} ${help}\n# TYPE ${name} ${type}\n${value}`).join('\n')}\n`;
  }
}

function toInviteDto(i: {
  id: string;
  note: string | null;
  expiresAt: Date;
  maxUses: number;
  uses: number;
  createdAt: Date;
}): ServerInviteDto {
  return {
    id: i.id,
    note: i.note,
    expiresAt: i.expiresAt.toISOString(),
    maxUses: i.maxUses,
    uses: i.uses,
    createdAt: i.createdAt.toISOString(),
  };
}

/** JSON-Datei lesen; fehlt sie oder ist sie kaputt: null */
async function readJson<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

/** Letzte Zeilen einer Textdatei (liest höchstens die letzten 64 KB) */
async function tailLines(path: string, lines: number): Promise<string[]> {
  let fh;
  try {
    fh = await open(path, 'r');
    const { size } = await fh.stat();
    const len = Math.min(size, 65_536);
    const buf = Buffer.alloc(len);
    await fh.read(buf, 0, len, size - len);
    return buf
      .toString('utf8')
      .split('\n')
      .map((l) => l.replace(/\r$/, ''))
      .filter((l) => l.trim() !== '')
      .slice(-lines);
  } catch {
    return [];
  } finally {
    await fh?.close();
  }
}
