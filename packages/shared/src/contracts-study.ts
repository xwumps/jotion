import { z } from 'zod';

/** Lernplan: Themen einer Klausur auf die Tage davor verteilen. */

export const STUDY_TOPICS_MAX = 40;
export const STUDY_MINUTES_MIN = 10;
/** Weiter im Voraus plant niemand sinnvoll, und die Liste bliebe nicht überschaubar */
export const STUDY_DAYS_MAX = 120;

export interface StudyTopic {
  title: string;
  /** Umfang: 1 klein, 2 mittel, 3 groß */
  size: 1 | 2 | 3;
}

export interface StudyPlanOptions {
  /** Erster möglicher Tag (YYYY-MM-DD) */
  from: string;
  /** Tag der Klausur, an ihm wird nicht mehr gelernt */
  exam: string;
  topics: StudyTopic[];
  minutesPerDay: number;
  /** Lerntage, 0 = Sonntag bis 6 = Samstag */
  weekdays: number[];
  /** Tage nur zum Wiederholen direkt vor der Klausur */
  reviewDays: number;
  /** Schon verplante Minuten je Tag (andere Klausuren) */
  busy?: Record<string, number>;
}

export interface StudyDay {
  day: string;
  kind: 'learn' | 'review';
  /** Namen der Themen; bei learn genau eines */
  topics: string[];
  minutes: number;
}

const nextDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/** Teilt eine Liste in genau n zusammenhängende, möglichst gleich schwere, nicht leere Gruppen. */
function partition<T>(items: T[], n: number, weight: (x: T) => number): T[][] {
  const total = items.reduce((s, x) => s + weight(x), 0);
  const groups: T[][] = Array.from({ length: n }, () => []);
  let g = 0;
  let sum = 0;
  items.forEach((x, i) => {
    // Weiter, wenn die Mitte des Eintrags hinter der Grenze liegt oder sonst Gruppen leer blieben
    const middle = sum + weight(x) / 2;
    const mustMove = items.length - i <= n - 1 - g;
    if (groups[g]!.length && g < n - 1 && (mustMove || middle > (total * (g + 1)) / n)) g++;
    groups[g]!.push(x);
    sum += weight(x);
  });
  return groups;
}

/**
 * Verteilt Themen auf die Lerntage bis zur Klausur.
 *  - Die letzten reviewDays Lerntage sind Wiederholung, der allerletzte über alle Themen. Es bleibt
 *    immer mindestens ein Tag zum Lernen.
 *  - Mehr Tage als Themen: Jedes Thema kommt in Runden mehrmals dran (mit Abstand statt am Stück),
 *    große öfter als kleine.
 *  - Mehr Themen als Tage: mehrere je Tag, die Zeit nach Umfang geteilt.
 *  - Tage, an denen kaum Zeit übrig ist, fallen weg.
 */
export function planStudy(o: StudyPlanOptions): StudyDay[] {
  const topics = o.topics.filter((x) => x.title.trim());
  if (!topics.length) return [];
  const days: { day: string; minutes: number }[] = [];
  for (let d = o.from, i = 0; d < o.exam && i < STUDY_DAYS_MAX; d = nextDay(d), i++) {
    const minutes = o.minutesPerDay - (o.busy?.[d] ?? 0);
    if (o.weekdays.includes(weekday(d)) && minutes >= STUDY_MINUTES_MIN)
      days.push({ day: d, minutes });
  }
  if (!days.length) return [];
  const reviews = Math.min(o.reviewDays, days.length - 1);
  const learn = days.slice(0, days.length - reviews);
  const out: StudyDay[] = [];

  if (topics.length >= learn.length) {
    partition(topics, learn.length, (x) => x.size).forEach((group, i) => {
      const { day, minutes } = learn[i]!;
      const sum = group.reduce((s, x) => s + x.size, 0);
      for (const x of group)
        out.push({
          day,
          kind: 'learn',
          topics: [x.title],
          minutes: group.length === 1 ? minutes : round5((minutes * x.size) / sum),
        });
    });
  } else {
    // Tage je Thema nach Umfang (größter Rest), jedes mindestens einmal
    const sum = topics.reduce((s, x) => s + x.size, 0);
    const spare = learn.length - topics.length;
    const share = topics.map((x) => (spare * x.size) / sum);
    const count = share.map((s) => 1 + Math.floor(s));
    const missing = learn.length - count.reduce((a, b) => a + b, 0);
    share
      .map((s, i) => ({ i, rest: s - Math.floor(s) }))
      .sort((a, b) => b.rest - a.rest || a.i - b.i)
      .slice(0, missing)
      .forEach(({ i }) => count[i]!++);
    const order: StudyTopic[] = [];
    for (let round = 0; order.length < learn.length; round++)
      topics.forEach((x, i) => count[i]! > round && order.push(x));
    learn.forEach(({ day, minutes }, i) =>
      out.push({ day, kind: 'learn', topics: [order[i]!.title], minutes }),
    );
  }

  // Wiederholung: erst Teile, am letzten Tag alles
  const review = days.slice(days.length - reviews);
  const parts = Math.min(reviews - 1, topics.length);
  const groups = parts > 0 ? partition(topics, parts, (x) => x.size) : [];
  review.forEach(({ day, minutes }, i) =>
    out.push({
      day,
      kind: 'review',
      topics: (i === reviews - 1 ? topics : groups[i % parts]!).map((x) => x.title),
      minutes,
    }),
  );
  return out;
}

const day = z.iso.date();

/** Plan in die Datenbank "Lernplan" schreiben (Vorschau kann vorher angepasst worden sein) */
export const saveStudyPlanSchema = z
  .object({
    exam: z.string().trim().min(1).max(200),
    entries: z
      .array(
        z
          .object({
            day,
            title: z.string().trim().min(1).max(500),
            minutes: z.number().int().min(1).max(1440),
          })
          .strict(),
      )
      .min(1)
      .max(200),
    /** Offene, noch nicht vergangene Einträge derselben Klausur vorher in den Papierkorb */
    replace: z.boolean().default(false),
  })
  .strict();
export type SaveStudyPlanInput = z.input<typeof saveStudyPlanSchema>;

export interface StudyPlanDto {
  /** Datenbank "Lernplan"; null, solange es keine gibt */
  databaseId: string | null;
  /** Offene Einträge ab heute, nach Tag */
  open: { day: string; exam: string; minutes: number }[];
}
export interface SaveStudyPlanDto {
  databaseId: string;
  created: number;
  replaced: number;
}
