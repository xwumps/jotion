/**
 * Planen: "Mein Tag" (Termine und Aufgaben mit Datum aus allen sichtbaren Datenbanken, dazu
 * To-dos mit Datumserwähnung), Schnellerfassung und Kalender-Abos.
 */
import { z } from 'zod';
import type { PageIcon } from './contracts';
import type { DateValue, OptionColor } from './contracts-database';
import { QUICK_TASK_PARTS } from './quick-task';

const timeZone = z.string().max(100);

/** Höchstens so viele Tage auf einmal */
export const PLANNER_MAX_DAYS = 31;

export const plannerQuerySchema = z
  .object({ from: z.iso.date(), to: z.iso.date(), tz: timeZone.optional() })
  .strict()
  .refine((v) => v.from <= v.to, 'Zeitraum ist ungültig')
  .refine(
    (v) => Date.parse(v.to) - Date.parse(v.from) < PLANNER_MAX_DAYS * 86_400_000,
    `Höchstens ${PLANNER_MAX_DAYS} Tage auf einmal`,
  );

export interface PlannerItemDto {
  /** Eindeutig je Eintrag (Zeile und Spalte oder Seite und Block) */
  key: string;
  /** row: Zeile einer Datenbank, todo: To-do mit Datumserwähnung in einer Seite */
  kind: 'row' | 'todo';
  /** Zeile bzw. Seite, in der das To-do steht */
  pageId: string;
  title: string;
  icon: PageIcon | null;
  /** Titel der Datenbank bzw. der Seite mit dem To-do */
  source: string;
  databaseId: string | null;
  /** Spalte mit dem Datum */
  propertyId: string | null;
  propertyName: string | null;
  blockId: string | null;
  date: DateValue;
  /** Erster und letzter Kalendertag in der Zeitzone des Betrachters */
  day: string;
  endDay: string;
  done: boolean;
  /** Spalte zum Abhaken mit den Werten für erledigt und offen; null bei Terminen und To-dos */
  check: { propertyId: string; on: string | boolean; off: string | boolean | null } | null;
  /** Darf abhaken bzw. verschieben */
  canCheck: boolean;
  canEdit: boolean;
}

export interface PlannerDto {
  today: string;
  /** Alles im Zeitraum, nach Tag und Uhrzeit, auch Erledigtes */
  items: PlannerItemDto[];
  /** Offene Aufgaben (mit Spalte zum Abhaken) und To-dos vor heute, neueste zuerst */
  overdue: PlannerItemDto[];
}

/** Kalender: Monatsansicht mit Rand (6 Wochen) und etwas Luft */
export const CALENDAR_MAX_DAYS = 62;

export const calendarQuerySchema = z
  .object({ from: z.iso.date(), to: z.iso.date(), tz: timeZone.optional() })
  .strict()
  .refine((v) => v.from <= v.to, 'Zeitraum ist ungültig')
  .refine(
    (v) => Date.parse(v.to) - Date.parse(v.from) < CALENDAR_MAX_DAYS * 86_400_000,
    `Höchstens ${CALENDAR_MAX_DAYS} Tage auf einmal`,
  );

/** Datenbank mit einer Spalte für ein Datum, im Kalender ein eigener "Kalender" */
export interface CalendarSourceDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  /** Spalte, in die neue Einträge ihr Datum bekommen */
  propertyId: string;
  /** Hat eine Spalte zum Abhaken: neue Termine kommen eher in eine Datenbank ohne */
  tasks: boolean;
  /** Darf Einträge anlegen und löschen */
  canEdit: boolean;
}

export interface CalendarDto {
  calendars: CalendarSourceDto[];
  items: PlannerItemDto[];
  /** Es gibt mehr Einträge, als auf einmal geladen werden */
  truncated: boolean;
}

/** Aufgaben: alles Offene auf einmal (Listen und Zähler rechnet der Browser) oder das Erledigte */
export const tasksQuerySchema = z
  .object({ view: z.enum(['open', 'done']).default('open'), tz: timeZone.optional() })
  .strict();

export interface TaskTagDto {
  name: string;
  color: OptionColor | string;
}

export interface TaskDto extends Omit<PlannerItemDto, 'date' | 'day' | 'endDay'> {
  /** null: ohne Datum (Eingang) */
  date: DateValue | null;
  day: string | null;
  endDay: string | null;
  /** rank: hoch 0, mittel 1, niedrig 2, andere Werte dahinter */
  priority: (TaskTagDto & { rank: number }) | null;
  tags: TaskTagDto[];
  editedAt: string;
}

export interface TasksDto {
  today: string;
  tasks: TaskDto[];
  /** Es gibt mehr Aufgaben, als auf einmal geladen werden */
  truncated: boolean;
}

/** To-do mit Datumserwähnung auf einen anderen Tag legen */
export const setTaskDateSchema = z.object({ from: z.iso.date(), to: z.iso.date() }).strict();

/** Schnellerfassung: Zieldatenbank wählen; null heißt eigene Liste "Aufgaben" */
export const quickCaptureSettingsSchema = z.object({ databaseId: z.uuid().nullable() }).strict();

export const quickTasksSchema = z
  .object({
    /** Eine Aufgabe je Zeile, z. B. "Mathe lernen morgen 18 Uhr #schule !hoch" */
    text: z.string().trim().min(1).max(20_000),
    timeZone: timeZone.optional(),
    /** Tag für Aufgaben ohne eigene Angabe */
    defaultDay: z.iso.date().optional(),
    /** Was im Titel stehen bleiben soll */
    ignore: z.array(z.enum(QUICK_TASK_PARTS)).max(3).optional(),
    /** Text für die Seite der Aufgabe, z. B. ein geteilter Link (nur bei einer Aufgabe) */
    note: z.string().max(20_000).optional(),
  })
  .strict();
export type QuickTasksInput = z.input<typeof quickTasksSchema>;

export interface QuickCaptureDatabaseDto {
  id: string;
  title: string;
  icon: PageIcon | null;
}
export interface QuickCaptureDto {
  /** Gewählte Datenbank; null, solange die eigene Liste noch nicht angelegt ist */
  databaseId: string | null;
  /** Wofür die Zieldatenbank eine Spalte hat */
  fields: { date: boolean; tags: boolean; priority: boolean };
  /** Datenbanken, in die der Nutzer schreiben darf */
  databases: QuickCaptureDatabaseDto[];
}
export interface QuickTasksResultDto {
  databaseId: string;
  rows: { id: string; title: string }[];
}

/** Kalender-Abo (iCal) anlegen; ohne Datenbank für alle Termine */
export const createCalendarFeedSchema = z
  .object({ name: z.string().trim().min(1).max(100), databaseId: z.uuid().nullable() })
  .strict();

export interface CalendarFeedDto {
  id: string;
  name: string;
  /** null: alle Termine */
  databaseId: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}
/** Die Adresse gibt es nur einmal, direkt nach dem Anlegen */
export interface CreatedCalendarFeedDto extends CalendarFeedDto {
  url: string;
}
export interface CalendarFeedsDto {
  feeds: CalendarFeedDto[];
  /** Sichtbare Datenbanken mit einer Spalte für ein Datum */
  databases: { id: string; title: string; icon: PageIcon | null }[];
}
