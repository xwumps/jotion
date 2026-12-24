/**
 * Planen: "Mein Tag" (Termine und Aufgaben mit Datum aus allen sichtbaren Datenbanken, dazu
 * To-dos mit Datumserwähnung), Schnellerfassung und Kalender-Abos.
 */
import { z } from 'zod';
import type { PageIcon } from './contracts';
import type { DateValue } from './contracts-database';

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

/** To-do mit Datumserwähnung auf einen anderen Tag legen */
export const setTaskDateSchema = z.object({ from: z.iso.date(), to: z.iso.date() }).strict();
