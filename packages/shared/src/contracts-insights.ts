/** Rückblick: Aktivität je Tag, Serien, Vergleich zweier Zeiträume, Stufen und Abzeichen. */
import { z } from 'zod';
import type { PageIcon } from './contracts';

export const ACTIVITY_METRICS = ['pages', 'cards', 'focus', 'habits', 'tasks'] as const;
export type ActivityMetric = (typeof ACTIVITY_METRICS)[number];
/** Bearbeitete Seiten, gelernte Karten, Fokus-Minuten, Gewohnheiten, erledigte Aufgaben */
export type ActivityDay = Record<ActivityMetric, number> & {
  day: string;
  /** Neu angelegte Seiten (Teil von pages) */
  created: number;
};

const DAY = 86_400_000;
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const shiftDay = (day: string, by: number) =>
  new Date(ms(day) + by * DAY).toISOString().slice(0, 10);
const dayCount = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY) + 1;

export type ActivityTotals = Omit<ActivityDay, 'day'> & { active: number };
const isActive = (d: ActivityDay) => ACTIVITY_METRICS.some((m) => d[m] > 0);

export function activityTotals(
  days: readonly ActivityDay[],
  from = '0000-00-00',
  to = '9999-99-99',
): ActivityTotals {
  const sum: ActivityTotals = {
    pages: 0,
    cards: 0,
    focus: 0,
    habits: 0,
    tasks: 0,
    created: 0,
    active: 0,
  };
  for (const d of days) {
    if (d.day < from || d.day > to) continue;
    for (const m of ACTIVITY_METRICS) sum[m] += d[m];
    sum.created += d.created;
    if (isActive(d)) sum.active++;
  }
  return sum;
}

/** Tage in Folge mit Aktivität. Ein noch leerer heutiger Tag unterbricht die Serie nicht. */
export function activityStreak(
  days: readonly ActivityDay[],
  today: string,
): { current: number; best: number } {
  let run = 0;
  let best = 0;
  let last = '';
  for (const day of days
    .filter((d) => isActive(d) && d.day <= today)
    .map((d) => d.day)
    .sort()) {
    run = last && shiftDay(last, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    last = day;
  }
  return { current: last && last >= shiftDay(today, -1) ? run : 0, best };
}

// ---------------------------------------------------------------- Zeiträume

export type ReviewPeriod = 'week' | 'month';

/** Woche (Montag bis Sonntag) oder Monat, in dem der Tag liegt */
export function periodRange(period: ReviewPeriod, day: string): { from: string; to: string } {
  if (period === 'week') {
    const from = shiftDay(day, -((new Date(ms(day)).getUTCDay() + 6) % 7));
    return { from, to: shiftDay(from, 6) };
  }
  const from = `${day.slice(0, 7)}-01`;
  return { from, to: shiftDay(`${shiftDay(from, 31).slice(0, 7)}-01`, -1) };
}
export const nextPeriod = (period: ReviewPeriod, from: string, by: 1 | -1) =>
  periodRange(period, by === -1 ? shiftDay(from, -1) : shiftDay(periodRange(period, from).to, 1));

/**
 * Zeitraum und Vorperiode. Läuft der Zeitraum noch, zählt die Vorperiode nur bis zum selben Tag,
 * sonst sähe jeder Montag nach einem Rückschritt aus.
 */
export function comparePeriods(
  days: readonly ActivityDay[],
  period: ReviewPeriod,
  day: string,
  today: string,
) {
  const range = periodRange(period, day);
  const before = nextPeriod(period, range.from, -1);
  const running = today >= range.from && today < range.to;
  const until = running ? shiftDay(before.from, dayCount(range.from, today) - 1) : before.to;
  return {
    ...range,
    running,
    now: activityTotals(days, range.from, range.to),
    before: activityTotals(days, before.from, until < before.to ? until : before.to),
  };
}

/** Kalenderwoche nach ISO 8601, z. B. { year: 2026, week: 53 } */
export function isoWeek(day: string): { year: number; week: number } {
  const thursday = shiftDay(periodRange('week', day).from, 3);
  const year = Number(thursday.slice(0, 4));
  return { year, week: Math.floor((dayCount(`${year}-01-01`, thursday) - 1) / 7) + 1 };
}

// ---------------------------------------------------------------- Stufen

/** Punkte je Einheit und Höchstzahl am Tag (ein großer Import soll keine Stufen schenken) */
const XP: Record<ActivityMetric, [each: number, cap: number]> = {
  pages: [5, 20],
  cards: [1, 200],
  focus: [1, 300],
  habits: [10, 10],
  tasks: [10, 20],
};
export const dayXp = (d: ActivityDay) =>
  ACTIVITY_METRICS.reduce((s, m) => s + XP[m][0] * Math.min(d[m], XP[m][1]), 0);

/** Punkte bis zum Beginn einer Stufe: 0, 100, 300, 600, 1000 ... */
export const levelStart = (level: number) => 50 * level * (level - 1);
export function levelOf(xp: number) {
  const level = Math.max(1, Math.floor((1 + Math.sqrt(1 + xp / 12.5)) / 2));
  const from = levelStart(level);
  const to = levelStart(level + 1);
  return { level, xp, from, to, progress: (xp - from) / (to - from) };
}

// ---------------------------------------------------------------- Abzeichen

export const BADGES = [
  ['pages1', 'pages', 10],
  ['pages2', 'pages', 100],
  ['pages3', 'pages', 1000],
  ['cards1', 'cards', 50],
  ['cards2', 'cards', 500],
  ['cards3', 'cards', 5000],
  ['focus1', 'focus', 60],
  ['focus2', 'focus', 600],
  ['focus3', 'focus', 6000],
  ['habits1', 'habits', 10],
  ['habits2', 'habits', 100],
  ['habits3', 'habits', 500],
  ['tasks1', 'tasks', 10],
  ['tasks2', 'tasks', 100],
  ['tasks3', 'tasks', 500],
  ['streak1', 'streak', 7],
  ['streak2', 'streak', 30],
  ['streak3', 'streak', 100],
  ['days', 'activeDays', 200],
  ['allround', 'allround', 4],
  ['focusDay', 'focusDay', 120],
  ['cardsDay', 'cardsDay', 100],
  ['early', 'early', 5],
  ['journal', 'journal', 30],
] as const satisfies readonly (readonly [string, string, number])[];
export type BadgeId = (typeof BADGES)[number][0];

export interface Badge {
  id: BadgeId;
  value: number;
  goal: number;
  done: boolean;
}
export function badges(
  days: readonly ActivityDay[],
  today: string,
  extra: { early: number; journal: number },
): Badge[] {
  const total = activityTotals(days);
  const max = (fn: (d: ActivityDay) => number) => days.reduce((m, d) => Math.max(m, fn(d)), 0);
  const values: Record<(typeof BADGES)[number][1], number> = {
    pages: total.pages,
    cards: total.cards,
    focus: total.focus,
    habits: total.habits,
    tasks: total.tasks,
    streak: activityStreak(days, today).best,
    activeDays: total.active,
    /** Verschiedene Bereiche an einem Tag */
    allround: max((d) => ACTIVITY_METRICS.filter((m) => d[m] > 0).length),
    focusDay: max((d) => d.focus),
    cardsDay: max((d) => d.cards),
    ...extra,
  };
  return BADGES.map(([id, key, goal]) => ({
    id,
    value: Math.min(values[key], goal),
    goal,
    done: values[key] >= goal,
  }));
}

// ---------------------------------------------------------------- Verträge

/** Beendete Fokus-Phasen; `key` macht wiederholtes Senden folgenlos */
export const focusSessionsSchema = z
  .object({
    sessions: z
      .array(
        z
          .object({
            key: z.string().min(1).max(80),
            day: z.iso.date(),
            endedAt: z.iso.datetime().nullable(),
            minutes: z.number().int().min(1).max(1440),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();
export type FocusSessionInput = z.input<typeof focusSessionsSchema>['sessions'][number];
/** Minuten je Tag der letzten 60 Tage */
export type FocusDaysDto = Record<string, number>;
export const FOCUS_DAYS = 60;

export const insightsQuerySchema = z.object({ tz: z.string().max(64).optional() });
export const insightsSettingsSchema = z.object({ showLevels: z.boolean() }).strict();
export const reviewQuerySchema = z.object({
  period: z.enum(['week', 'month']),
  day: z.iso.date(),
  tz: z.string().max(64).optional(),
});

export interface InsightPageDto {
  id: string;
  workspaceId: string;
  title: string;
  icon: PageIcon | null;
  /** Besuche (meistbesucht) oder Stunden mit Änderungen (Rückblick) */
  count: number;
}
export interface InsightsDto {
  today: string;
  /** Nur Tage mit Aktivität, aufsteigend, von Anfang an */
  days: ActivityDay[];
  /** An so vielen der letzten 90 Tage warst du in dieser Stunde aktiv (0 bis 23 Uhr) */
  hours: number[];
  /** Tage mit Aktivität zwischen 4 und 7 Uhr */
  early: number;
  /** Tagesnotizen */
  journal: number;
  topPages: InsightPageDto[];
  showLevels: boolean;
}
export interface ReviewDto {
  /** Seiten, an denen im Zeitraum am längsten gearbeitet wurde */
  worked: InsightPageDto[];
  created: InsightPageDto[];
}
