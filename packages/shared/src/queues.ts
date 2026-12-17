/** Gemeinsame Konstanten für Hintergrundjobs (BullMQ) zwischen api und worker. */
export const QUEUE_PREFIX = 'jotion';

export const QUEUES = {
  system: 'system',
  compute: 'compute',
  integrations: 'integrations',
} as const;

/** Phase 8: Integrationen */
export const INTEGRATION_JOBS = {
  /** Eine Verbindung synchronisieren (Job-ID = Verbindungs-ID, nie parallel) */
  sync: 'sync',
  /** Fällige Verbindungen finden und Sync-Jobs anlegen */
  schedule: 'schedule',
} as const;
export interface SyncJob {
  connectionId: string;
  trigger: 'manual' | 'schedule';
}
export const INTEGRATION_SCHEDULE_INTERVAL_MS = 60_000;

/** Phase 6: Berechnete Properties (Rollups, Formeln) */
export const COMPUTE_JOBS = {
  /** Abhängige Zeilen über Relationen neu berechnen */
  propagate: 'propagate',
  /** Alle Zeilen einer Datenbank neu berechnen (geändertes Schema) */
  recomputeDatabase: 'recompute-database',
  /** Formeln mit now()/today() regelmäßig auffrischen */
  refreshVolatile: 'refresh-volatile',
} as const;

export interface PropagateJob {
  databaseId: string;
  rowIds: string[];
  /** Zusätzlich betroffene Zeilen je Datenbank (z. B. alte und neue Ziele einer Relation) */
  extra?: Record<string, string[]>;
  actorId?: string | null;
}
export interface RecomputeDatabaseJob {
  databaseId: string;
  actorId?: string | null;
}
export const VOLATILE_REFRESH_INTERVAL_MS = 60 * 60 * 1000;

export const SYSTEM_JOBS = {
  heartbeat: 'heartbeat',
  maintenance: 'maintenance',
  reminders: 'reminders',
  /** Bereich Schule: Hinweise bei Entfall, Vertretung und Raumänderung */
  schoolNotices: 'school-notices',
} as const;

/** So oft prüft der Worker den Stundenplan auf neue Änderungen. */
export const SCHOOL_NOTICE_INTERVAL_MS = 5 * 60 * 1000;
/** So weit im Voraus wird über Änderungen im Stundenplan informiert. */
export const SCHOOL_NOTICE_AHEAD_MS = 7 * 24 * 60 * 60 * 1000;

/** 1.3.6: So oft prüft der Worker fällige Erinnerungen. */
export const REMINDER_INTERVAL_MS = 60 * 1000;
/** Erinnerungen, die länger als das überfällig sind, werden still übersprungen (z. B. neu gesetzt). */
export const REMINDER_GRACE_MS = 6 * 60 * 60 * 1000;

/** Seiten im Papierkorb werden nach so vielen Tagen endgültig gelöscht. */
export const TRASH_RETENTION_DAYS = 30;
/** Veröffentlichte Realtime-Ereignisse werden nach so vielen Tagen entfernt. */
export const EVENT_RETENTION_DAYS = 7;
export const MAINTENANCE_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Redis-Schlüssel, in den der Worker regelmäßig einen Zeitstempel schreibt. */
export const WORKER_HEARTBEAT_KEY = `${QUEUE_PREFIX}:worker:heartbeat`;
export const WORKER_HEARTBEAT_INTERVAL_MS = 15_000;
/** Ein Heartbeat älter als das gilt als ausgefallen. */
export const WORKER_HEARTBEAT_MAX_AGE_MS = 60_000;

export interface WorkerHeartbeat {
  at: number;
  pid: number;
  version: string;
}

export function isHeartbeatFresh(
  hb: WorkerHeartbeat | null,
  now = Date.now(),
  maxAgeMs = WORKER_HEARTBEAT_MAX_AGE_MS,
): boolean {
  return hb !== null && now - hb.at <= maxAgeMs;
}

export function parseHeartbeat(raw: string | null): WorkerHeartbeat | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<WorkerHeartbeat>;
    return typeof v.at === 'number'
      ? { at: v.at, pid: v.pid ?? 0, version: v.version ?? '' }
      : null;
  } catch {
    return null;
  }
}
