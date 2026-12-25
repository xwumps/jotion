import { z } from 'zod';
import { SUBJECT_COLORS, type SubjectColor } from './school';

/** Phase 8: Integrationen (Verbindungen, Quellen, Mapping, Sync-Läufe, Konflikte). */

const id = z.uuid();

export const CONNECTOR_TYPES = [
  'ical',
  'caldav',
  'iserv',
  // Phase 11
  'icloud',
  'nextcloud',
  'webdav',
  'google',
  'microsoft',
  'dropbox',
  'telegram',
  'webuntis',
] as const;
export type ConnectorType = (typeof CONNECTOR_TYPES)[number];

export const CONNECTION_STATUSES = ['active', 'paused', 'error'] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export const DELETION_POLICIES = ['mark', 'archive', 'trash'] as const;
export type DeletionPolicy = (typeof DELETION_POLICIES)[number];

/**
 * remote: Remote-Wert gewinnt immer. local_preserve (Standard): Drei-Wege-Vergleich, lokale
 * Änderungen bleiben, Konflikte werden protokolliert. once: nur beim Anlegen.
 */
export const FIELD_OWNERSHIPS = ['remote', 'local_preserve', 'once'] as const;
export type FieldOwnership = (typeof FIELD_OWNERSHIPS)[number];

/** Normalisierte Felder je Art (siehe Connector-SDK) */
export const RECORD_FIELDS = {
  event: [
    'title',
    'description',
    'date',
    'start',
    'end',
    'allDay',
    'location',
    'organizer',
    'url',
    'categories',
    'status',
  ],
  task: [
    'title',
    'description',
    'date',
    'due',
    'completed',
    'priority',
    'categories',
    'status',
    'url',
  ],
  /** Phase 11: E-Mail und Telegram */
  message: ['title', 'description', 'date', 'from', 'to', 'categories', 'read', 'url'],
  /** Phase 11: Drive, OneDrive, Dropbox, WebDAV */
  file: ['title', 'path', 'size', 'mime', 'date', 'url'],
  /** WebUntis: Fächer, Stunden, Klausuren (Ferien sind Termine) */
  subject: ['title', 'shortName', 'longName', 'color', 'teachers'],
  lesson: [
    'title',
    'date',
    'subject',
    'subjectName',
    'subjectShort',
    'period',
    'periodEnd',
    'teachers',
    'teacherShort',
    'rooms',
    'classes',
    'status',
    'cancelled',
    'originalTeachers',
    'originalRooms',
    'substitutionText',
    'info',
    'lessonText',
    'description',
  ],
  exam: ['title', 'date', 'subject', 'subjectName', 'examType', 'description'],
} as const;

/** Sync-Intervall in Minuten: 15 min bis 24 h */
export const SYNC_INTERVALS = [15, 30, 60, 180, 360, 720, 1440] as const;

export const TEMPLATE_SOURCE = 'template';

export const mappingFieldSchema = z
  .object({
    /** Feld des Datensatzes oder "template" */
    source: z.string().min(1).max(40),
    /** "title" oder Property-ID */
    target: z.union([z.literal('title'), id]),
    ownership: z.enum(FIELD_OWNERSHIPS).default('local_preserve'),
    /** Vorlage wie "{{categories}}: {{title}}" (nur bei source = template) */
    template: z.string().max(500).optional(),
    /** Auswahl/Status: fehlende Optionen anlegen */
    autoCreateOptions: z.boolean().default(true),
    /** Wahrheitswert in Auswahl/Status: Optionsnamen für wahr und falsch */
    trueOption: z.string().max(100).optional(),
    falseOption: z.string().max(100).optional(),
    /**
     * Relation als Ziel: Remote-ID einer anderen Quelle derselben Verbindung. Der Feldwert enthält
     * externe IDs von Datensätzen dieser Quelle; verknüpft werden deren Zeilen.
     */
    relationSource: z.string().min(1).max(500).optional(),
  })
  .strict();
export type MappingField = z.output<typeof mappingFieldSchema>;

export const mappingSchema = z
  .object({
    fields: z.array(mappingFieldSchema).max(50).default([]),
    /** Beschreibung beim Anlegen als Seiteninhalt übernehmen */
    descriptionToContent: z.boolean().default(true),
    /** Auswahl-Property für den Sync-Status (Optionen "Aktiv", "Entfernt") */
    syncStatusPropertyId: id.nullable().default(null),
  })
  .strict()
  .superRefine((m, ctx) => {
    const seen = new Set<string>();
    m.fields.forEach((f, i) => {
      if (seen.has(f.target))
        ctx.addIssue({
          code: 'custom',
          path: ['fields', i, 'target'],
          message: 'Ziel doppelt zugeordnet',
        });
      seen.add(f.target);
      if (f.source === TEMPLATE_SOURCE && !f.template)
        ctx.addIssue({ code: 'custom', path: ['fields', i, 'template'], message: 'Vorlage fehlt' });
    });
  });
export type Mapping = z.output<typeof mappingSchema>;

export const sourceOptionsSchema = z
  .object({
    expandRecurring: z.boolean().default(true),
    windowPastDays: z.number().int().min(0).max(365).default(30),
    windowFutureDays: z.number().int().min(1).max(730).default(180),
  })
  .strict();

const secretsSchema = z.record(z.string().max(40), z.string().max(4096));
const configSchema = z.record(z.string().max(40), z.unknown());

export const createConnectionSchema = z
  .object({
    type: z.enum(CONNECTOR_TYPES),
    name: z.string().trim().min(1).max(100),
    config: configSchema,
    secrets: secretsSchema.default({}),
    intervalMinutes: z.number().int().min(15).max(1440).default(60),
  })
  .strict();

export const updateConnectionSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    config: configSchema.optional(),
    /** Nur gesetzte Schlüssel werden ersetzt; leere Zeichenkette entfernt ein Geheimnis */
    secrets: secretsSchema.optional(),
    syncEnabled: z.boolean().optional(),
    intervalMinutes: z.number().int().min(15).max(1440).optional(),
  })
  .strict();

/** Verbindung vor dem Speichern testen */
export const testConnectionSchema = z
  .object({
    type: z.enum(CONNECTOR_TYPES),
    config: configSchema,
    secrets: secretsSchema.default({}),
  })
  .strict();

export const updateSourceSchema = z
  .object({
    enabled: z.boolean().optional(),
    targetDatabaseId: id.nullable().optional(),
    mapping: mappingSchema.optional(),
    options: sourceOptionsSchema.optional(),
    deletionPolicy: z.enum(DELETION_POLICIES).optional(),
  })
  .strict();

/** Neue Ziel-Datenbank mit vorgeschlagenen Properties anlegen */
export const createTargetDatabaseSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    /** Elternseite; ohne Angabe auf oberster Ebene im privaten Bereich */
    parentId: id.nullable().default(null),
  })
  .strict();

export const disconnectSchema = z
  .object({
    /** keep: synchronisierte Zeilen bleiben (Standard), archive: archivieren */
    rows: z.enum(['keep', 'archive']).default('keep'),
  })
  .strict();

/** Bereich "Schule" aus einer WebUntis-Verbindung anlegen */
export const schoolSetupSchema = z
  .object({
    /** Elternseite; ohne Angabe auf oberster Ebene */
    parentId: id.nullable().default(null),
    /** Bereich auf oberster Ebene: privat oder Team */
    scope: z.enum(['PRIVATE', 'TEAM']).default('PRIVATE'),
    /** Notensystem: 1 bis 6 (kleiner ist besser) oder 0 bis 15 Punkte */
    gradeScale: z.enum(['1-6', '0-15']).default('1-6'),
  })
  .strict();
export const GRADE_SCALES = ['1-6', '0-15'] as const;
export type GradeScale = (typeof GRADE_SCALES)[number];

export const SCHOOL_DATABASES = [
  'subjects',
  'lessons',
  'holidays',
  'homework',
  'exams',
  'grades',
] as const;
export type SchoolDatabase = (typeof SCHOOL_DATABASES)[number];

export interface SchoolSetupDto {
  areaId: string;
  /** Seite "Schule" mit allen Datenbanken */
  pageId: string;
  databases: Record<SchoolDatabase, string>;
  /** Quellen, die mit einer Datenbank verbunden wurden (Remote-IDs) */
  connectedSources: string[];
}

/** Wählbare Uhrzeiten der Vorschau auf den nächsten Schultag */
export const EVENING_HOURS = [16, 17, 18, 19, 20, 21, 22] as const;

/** Bereich Schule einer WebUntis-Verbindung (für die Einstellungen der Verbindung) */
export interface SchoolAreaDto {
  id: string;
  pageId: string;
  /** Hinweise bei Entfall, Vertretung und Raumänderung */
  notify: boolean;
  /** Vorschau auf den nächsten Schultag als Push um diese Uhrzeit (volle Stunde); null: aus */
  eveningHour: number | null;
  /** Darf der Nutzer die Einstellungen ändern (Bearbeiten-Recht auf der Seite "Schule") */
  canEdit: boolean;
}

export const schoolAreaPatchSchema = z
  .object({
    notify: z.boolean().optional(),
    eveningHour: z.number().int().min(EVENING_HOURS[0]).max(EVENING_HOURS.at(-1)!).nullish(),
    /** Farbe eines Fachs im Stundenplan; null stellt die automatische Farbe wieder her */
    subjectColor: z.object({ subjectId: id, color: z.enum(SUBJECT_COLORS).nullable() }).optional(),
  })
  .strict();

/** Bereich Schule in einer Liste (Karten auf der Startseite, Seite "Schule") */
export interface SchoolAreaListItemDto {
  id: string;
  pageId: string;
  title: string;
}

export const timetableQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    tz: z.string().max(100).optional(),
  })
  .strict()
  .refine((v) => v.from <= v.to, 'Zeitraum ist ungültig')
  .refine(
    (v) => Date.parse(v.to) - Date.parse(v.from) <= 31 * 86_400_000,
    'Höchstens 31 Tage auf einmal',
  );

/**
 * Zustand einer Stunde im Stundenplan. "note": Plan unverändert, aber mit Vertretungstext
 * (z. B. "selbstständiges Arbeiten").
 */
export const LESSON_STATES = [
  'normal',
  'cancelled',
  'substitution',
  'roomChange',
  'additional',
  'exam',
  'note',
] as const;
export type LessonState = (typeof LESSON_STATES)[number];

export interface SchoolSubjectDto {
  id: string;
  title: string;
  short: string;
  color: SubjectColor;
}
export interface TimetableLessonDto {
  id: string;
  title: string;
  /** Beginn und Ende als UTC-Zeitpunkt */
  start: string;
  end: string;
  /** Kalendertag in der Zeitzone des Betrachters */
  day: string;
  period: number | null;
  subjectId: string | null;
  state: LessonState;
  teacher: string;
  room: string;
  originalTeacher: string;
  originalRoom: string;
  substitution: string;
  info: string;
  /** Hausaufgaben, die zu dieser Stunde fällig sind */
  homework: { id: string; title: string; done: boolean }[];
  /** Eingetragene Klausuren in dieser Stunde */
  exams: { id: string; title: string }[];
}
export interface SchoolHolidayDto {
  title: string;
  /** Erster und letzter freier Tag */
  start: string;
  end: string;
}
export interface TimetableDto {
  areaId: string;
  pageId: string;
  title: string;
  /** Darf Hausaufgaben und Klausuren anlegen und Farben ändern */
  canEdit: boolean;
  lessons: TimetableLessonDto[];
  subjects: SchoolSubjectDto[];
  holidays: SchoolHolidayDto[];
  /** Nächster Tag (ab heute) mit einer Stunde, die noch nicht vorbei ist und nicht ausfällt */
  nextSchoolDay: string | null;
  /** Letzter Tag, für den Stunden im Plan stehen */
  lastDay: string | null;
  sync: {
    connectionId: string;
    lastSyncedAt: string | null;
    error: string | null;
    /** Nur wem die Verbindung gehört, der kann den Abgleich starten */
    canSync: boolean;
  } | null;
}

export interface SchoolHomeworkItemDto {
  id: string;
  title: string;
  subjectId: string | null;
  due: string | null;
  done: boolean;
}
export interface SchoolExamItemDto {
  /** Seite der Klausur oder, wenn nur im Vertretungstext angekündigt, der Stunde */
  id: string;
  title: string;
  subjectId: string | null;
  day: string;
  start: string | null;
  topics: string;
  /** exam: eigener Eintrag, lesson: Klausur steht nur im Stundenplan */
  source: 'exam' | 'lesson';
}
/** Karten "Hausaufgaben" und "Klausuren" */
export interface SchoolAgendaDto {
  areaId: string;
  canEdit: boolean;
  databases: { homework: string; exams: string };
  /** Spalte "Erledigt" der Hausaufgaben (zum Abhaken) */
  doneProperty: string | null;
  subjects: SchoolSubjectDto[];
  homework: SchoolHomeworkItemDto[];
  exams: SchoolExamItemDto[];
}

/** Hausaufgabe oder Klausur aus einer Stunde anlegen */
export const schoolLessonActionSchema = z
  .object({
    lessonId: id,
    /** Letzte Stunde einer Doppelstunde: die Klausur reicht bis zu ihrem Ende */
    untilLessonId: id.optional(),
    title: z.string().trim().min(1).max(200),
  })
  .strict();

/** Wozu eine Seite im Bereich Schule gehört (für Knöpfe auf Zeilenseiten) */
export interface SchoolContextDto {
  areaId: string;
  /** Rolle der Datenbank, in der die Zeile liegt */
  role: SchoolDatabase;
  gradeScale: GradeScale;
  databases: Record<SchoolDatabase, string>;
}

export interface SchoolGradeStats {
  /** Gewichteter Schnitt (Gewichtung leer = 1), null ohne Noten */
  average: number | null;
  /** Summe der gewichteten Noten (für den Notenrechner) */
  sum: number;
  weightSum: number;
  count: number;
}
export interface SchoolSubjectGradesDto extends SchoolGradeStats {
  subjectId: string;
  title: string;
  /** Halbjahre: 1 = August bis Januar, 2 = Februar bis Juli, je mit Schuljahr (z. B. "2026/27") */
  terms: (SchoolGradeStats & { schoolYear: string; term: 1 | 2 })[];
}
export interface SchoolGradesDto {
  gradeScale: GradeScale;
  subjects: SchoolSubjectGradesDto[];
  /** Schnitt über alle Fächer (Mittel der Fachschnitte) */
  average: number | null;
}

export const resolveConflictSchema = z.object({ resolution: z.enum(['remote', 'local']) }).strict();

export interface SourceDto {
  id: string;
  remoteId: string;
  name: string;
  kinds: string[];
  enabled: boolean;
  targetDatabaseId: string | null;
  targetDatabaseTitle: string | null;
  mapping: Mapping;
  options: z.output<typeof sourceOptionsSchema>;
  deletionPolicy: DeletionPolicy;
  lastSyncedAt: string | null;
  entityCount: number;
}

export interface SyncStats {
  created: number;
  updated: number;
  unchanged: number;
  deleted: number;
  conflicts: number;
  skipped: number;
  errors: number;
}

export interface SyncRunDto {
  id: string;
  trigger: 'manual' | 'schedule';
  status: 'running' | 'succeeded' | 'partial' | 'failed';
  stats: Partial<SyncStats>;
  errors: { source?: string; externalId?: string; message: string }[];
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface ConnectionDto {
  id: string;
  type: ConnectorType;
  name: string;
  config: Record<string, unknown>;
  /** Namen der gespeicherten Geheimnisse (nie die Werte) */
  secretKeys: string[];
  status: ConnectionStatus;
  statusMessage: string | null;
  accountLabel: string | null;
  syncEnabled: boolean;
  intervalMinutes: number;
  nextSyncAt: string | null;
  lastSyncAt: string | null;
  sources: SourceDto[];
  lastRun: SyncRunDto | null;
  openConflicts: number;
}

export interface ConnectionTestDto {
  ok: boolean;
  accountLabel: string | null;
  sources: {
    remoteId: string;
    name: string;
    kinds: string[];
    /** Voreinstellung des Zeitfensters beim Anlegen (z. B. WebUntis-Stundenplan) */
    options?: Partial<z.input<typeof sourceOptionsSchema>>;
  }[];
  capabilities: Record<string, boolean>;
  error: { code: string; message: string } | null;
}

export interface ConflictDto {
  id: string;
  rowId: string | null;
  rowTitle: string | null;
  sourceName: string;
  field: string;
  fieldName: string;
  localValue: unknown;
  remoteValue: unknown;
  createdAt: string;
}

export interface MappingPreviewDto {
  /** Erste Datensätze mit den Werten, die in die Zeile geschrieben würden */
  rows: {
    externalId: string;
    kind: string;
    title: string;
    values: Record<string, unknown>;
    raw: Record<string, unknown>;
  }[];
  /** Optionen, die neu angelegt würden, je Property */
  newOptions: Record<string, string[]>;
  errors: string[];
}

// ---------------------------------------------------------------- Phase 11: OAuth

export const OAUTH_CONNECTOR_TYPES = ['google', 'microsoft', 'dropbox'] as const;

export const oauthStartSchema = z
  .object({
    type: z.enum(OAUTH_CONNECTOR_TYPES),
    name: z.string().trim().min(1).max(100).optional(),
    /** Bestehende Verbindung neu anmelden (abgelaufene oder widerrufene Freigabe) */
    connectionId: id.optional(),
    intervalMinutes: z.number().int().min(15).max(1440).default(60),
  })
  .strict();

export interface ConnectorInfoDto {
  type: string;
  displayName: string;
  authKind: 'basic' | 'none' | 'token' | 'oauth2';
  configFields: string[];
  secretFields: string[];
  capabilities: { kinds: string[]; incremental: boolean; write: boolean };
  /** OAuth: auf diesem Server eingerichtet (Client-ID vorhanden) */
  available: boolean;
}
