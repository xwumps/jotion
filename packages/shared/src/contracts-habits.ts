/** Gewohnheiten: persönliche Liste mit einem Haken je Kalendertag. */
import { z } from 'zod';
import { pageIconSchema, type PageIcon } from './contracts';

export const HABIT_COLORS = [
  'green',
  'blue',
  'purple',
  'pink',
  'red',
  'orange',
  'yellow',
  'gray',
] as const;
export type HabitColor = (typeof HABIT_COLORS)[number];
export const MAX_HABITS = 50;
/** So viele Tage zurück liefert die API die Haken (53 Wochen für die Jahresübersicht) */
export const HABIT_DAYS = 371;

/** Wochentage 1 (Montag) bis 7 (Sonntag) */
const weekdays = z
  .array(z.number().int().min(1).max(7))
  .min(1)
  .max(7)
  .transform((d) => [...new Set(d)].sort());

export const createHabitSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    icon: pageIconSchema.nullable().default(null),
    color: z.enum(HABIT_COLORS).default('green'),
    weekdays: weekdays.default([1, 2, 3, 4, 5, 6, 7]),
  })
  .strict();
export type CreateHabitInput = z.input<typeof createHabitSchema>;

export const updateHabitSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    icon: pageIconSchema.nullable(),
    color: z.enum(HABIT_COLORS),
    weekdays,
    archived: z.boolean(),
  })
  .partial()
  .strict();
export type UpdateHabitInput = z.input<typeof updateHabitSchema>;

export const habitOrderSchema = z.object({ ids: z.array(z.uuid()).max(MAX_HABITS * 2) }).strict();
export const habitCheckSchema = z.object({ done: z.boolean() }).strict();

export interface HabitDto {
  id: string;
  name: string;
  icon: PageIcon | null;
  color: HabitColor;
  weekdays: number[];
  archived: boolean;
  /** Erledigte Tage (YYYY-MM-DD, aufsteigend) der letzten HABIT_DAYS Tage */
  checks: string[];
}

export interface HabitStats {
  /** Geplante Tage in Folge bis heute; ein noch offener heutiger Tag unterbricht sie nicht */
  streak: number;
  best: number;
  /** Anteil erledigter geplanter Tage der letzten 30 Tage (0 bis 1), null ohne geplanten Tag */
  rate: number | null;
}

const DAY = 86_400_000;
const shift = (day: string, by: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY).toISOString().slice(0, 10);

/** Wochentag 1 (Montag) bis 7 (Sonntag) eines Kalendertags */
export const isoWeekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/** Serie, beste Serie und Quote. Haken an nicht geplanten Tagen zählen in der Serie mit. */
export function habitStats(
  habit: Pick<HabitDto, 'checks' | 'weekdays'>,
  today: string,
): HabitStats {
  const done = new Set(habit.checks);
  const first = habit.checks[0];
  if (!first) return { streak: 0, best: 0, rate: null };
  let run = 0;
  let best = 0;
  let planned = 0;
  let hit = 0;
  const since = shift(today, -29);
  for (let day = first; day <= today; day = shift(day, 1)) {
    const due = habit.weekdays.includes(isoWeekday(day));
    if (done.has(day)) best = Math.max(best, ++run);
    else if (due && day !== today) run = 0;
    if (due && day >= since && (day !== today || done.has(day))) {
      planned++;
      if (done.has(day)) hit++;
    }
  }
  return { streak: run, best, rate: planned ? hit / planned : null };
}
