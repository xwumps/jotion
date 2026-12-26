/**
 * Familienplaner: Wiederholungen, wer mit einer Aufgabe dran ist und die Eingabezeile
 * ("Mia Fußball jeden Dienstag 17:00"). Reine Funktionen auf Kalendertagen (JJJJ-MM-TT), damit
 * Server, Planer, Kalender und "Mein Tag" dasselbe Ergebnis haben.
 */
import type {
  FamilyCheckDto,
  FamilyChoreDto,
  FamilyDto,
  FamilyEventDto,
  FamilyPersonDto,
} from './contracts-family';
import { dayIndex, LONG_DAY, parseQuickTask, weekday } from './quick-task';

export const FAMILY_REPEATS = ['none', 'daily', 'weekly', 'biweekly', 'monthly', 'yearly'] as const;
export type FamilyRepeat = (typeof FAMILY_REPEATS)[number];
/** each: alle Genannten; day: jedes Mal die nächste Person; week: Wechsel jede Woche */
export const FAMILY_TURNS = ['each', 'day', 'week'] as const;
export type FamilyTurn = (typeof FAMILY_TURNS)[number];

const DAY_MS = 86_400_000;
const num = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const str = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
/** 1 = Montag */
const isoDay = (day: string) => weekday(day) + 1;
const monday = (day: string) => num(day) - weekday(day);
const weeksBetween = (a: string, b: string) => (monday(b) - monday(a)) / 7;
const lastOfMonth = (day: string) =>
  new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).getUTCDate();
/** Der 31. ist in kurzen Monaten der letzte Tag, der 29. Februar sonst der 28. */
const sameDate = (start: string, day: string) =>
  Number(day.slice(8)) === Math.min(Number(start.slice(8)), lastOfMonth(day));

/** Findet der Termin an diesem Tag statt? */
export function eventOn(
  e: Pick<FamilyEventDto, 'day' | 'endDay' | 'repeat' | 'weekdays' | 'until' | 'skipped'>,
  day: string,
): boolean {
  if (day < e.day) return false;
  if (e.repeat === 'none') return day <= (e.endDay ?? e.day);
  if ((e.until && day > e.until) || e.skipped.includes(day)) return false;
  switch (e.repeat) {
    case 'daily':
      return true;
    case 'weekly':
    case 'biweekly':
      return (
        (e.weekdays.length ? e.weekdays : [isoDay(e.day)]).includes(isoDay(day)) &&
        (e.repeat === 'weekly' || weeksBetween(e.day, day) % 2 === 0)
      );
    case 'monthly':
      return sameDate(e.day, day);
    case 'yearly':
      return day.slice(5, 7) === e.day.slice(5, 7) && sameDate(e.day, day);
  }
}

/** Termine eines Tages: Ganztägiges zuerst, dann nach Uhrzeit */
export const eventsOn = (events: FamilyEventDto[], day: string): FamilyEventDto[] =>
  events
    .filter((e) => eventOn(e, day))
    .sort(
      (a, b) =>
        (a.startTime ?? '').localeCompare(b.startTime ?? '') || a.title.localeCompare(b.title),
    );

/** Wie oft die Aufgabe vom Start bis vor diesem Tag dran war */
function timesBefore(c: Pick<FamilyChoreDto, 'startDay' | 'weekdays'>, day: string): number {
  const days = num(day) - num(c.startDay);
  const rest = Array.from({ length: days % 7 }, (_, i) => isoDay(str(num(day) - 1 - i)));
  return (
    Math.floor(days / 7) * c.weekdays.length + rest.filter((d) => c.weekdays.includes(d)).length
  );
}

/** Wer an diesem Tag dran ist: null = nicht fällig, leer = wer gerade Zeit hat */
export function choreFor(
  c: Pick<FamilyChoreDto, 'personIds' | 'turn' | 'weekdays' | 'startDay'>,
  day: string,
): string[] | null {
  if (day < c.startDay) return null;
  if (c.weekdays.length ? !c.weekdays.includes(isoDay(day)) : day !== c.startDay) return null;
  if (c.turn === 'each' || c.personIds.length < 2) return c.personIds;
  const n =
    c.turn === 'week' ? weeksBetween(c.startDay, day) : c.weekdays.length ? timesBefore(c, day) : 0;
  return [c.personIds[n % c.personIds.length]!];
}

/** Eine Aufgabe an einem Tag für eine Person (null: noch niemand) */
export interface FamilyDuty {
  chore: FamilyChoreDto;
  personId: string | null;
  /** Tag, unter dem das Häkchen steht; bei verspäteten einmaligen Aufgaben der Starttag */
  day: string;
  /** Wer es gemacht hat; kann von personId abweichen */
  doneBy: string | null;
}

/**
 * Aufgaben eines Tages. Einmalige, die liegen geblieben sind, stehen beim heutigen Tag, bis sie
 * erledigt sind.
 */
export function dutiesOn(
  chores: FamilyChoreDto[],
  checks: FamilyCheckDto[],
  day: string,
  today: string,
): FamilyDuty[] {
  return chores.flatMap((chore): FamilyDuty[] => {
    const late = !chore.weekdays.length && chore.startDay < day && day === today;
    const on = late ? chore.startDay : day;
    const persons = choreFor(chore, on);
    if (!persons) return [];
    const done = checks.filter((c) => c.choreId === chore.id && c.day === on);
    const each = chore.turn === 'each' && persons.length > 1;
    const list = (persons.length ? persons : [null]).map((personId) => ({
      chore,
      personId,
      day: on,
      doneBy: (each ? done.find((c) => c.personId === personId) : done[0])?.personId ?? null,
    }));
    return late ? list.filter((d) => !d.doneBy) : list;
  });
}

/** Was eine Person an einem Tag angeht: eigene Termine, Termine für alle und Begleitung */
export const concerns = (
  e: Pick<FamilyEventDto, 'personIds' | 'helperId'>,
  personId: string,
): boolean => !e.personIds.length || e.personIds.includes(personId) || e.helperId === personId;

/** Kurzer Stand für heute */
export function familyToday(data: FamilyDto, today: string) {
  const duties = dutiesOn(data.chores, data.checks, today, today);
  return {
    events: eventsOn(data.events, today).length,
    open: duties.filter((d) => !d.doneBy).length,
  };
}

export interface FamilyLine {
  title: string;
  personIds: string[];
  day: string;
  startTime: string | null;
  endTime: string | null;
  repeat: FamilyRepeat;
  weekdays: number[];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Zerlegt eine Zeile in Termin, Personen und Wiederholung; Unklares bleibt im Titel */
export function parseFamilyLine(
  text: string,
  ctx: {
    today: string;
    nowMinutes: number;
    people: Pick<FamilyPersonDto, 'id' | 'name'>[];
  },
): FamilyLine {
  let rest = ` ${text.replace(/\s+/g, ' ').trim()} `;
  let repeat: FamilyRepeat = 'none';
  let days: number[] = [];

  const DAYS = `(?:${LONG_DAY})s?`;
  const weekly = new RegExp(
    `(?<=\\s)(?:(?:immer\\s+)?(?:am\\s+)?(?:(jeden\\s+zweiten|every\\s+other)|jeden|every)\\s+(${DAYS}(?:(?:\\s*,\\s*|\\s+(?:und|and)\\s+)(?:jeden\\s+)?${DAYS})*)|((?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)s(?:(?:\\s*,\\s*|\\s+und\\s+)(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)s)*))(?=[\\s,.!])`,
    'iu',
  );
  const m = weekly.exec(rest);
  if (m) {
    repeat = m[1] ? 'biweekly' : 'weekly';
    const words = (m[2] ?? m[3]!).match(/\p{L}+/gu)!;
    days = [
      ...new Set(
        words
          .map((w) => {
            const i = dayIndex(w);
            return (i < 0 ? dayIndex(w.replace(/s$/i, '')) : i) + 1;
          })
          .filter((d) => d > 0),
      ),
    ].sort((a, b) => a - b);
    rest = rest.replace(m[0], ' ');
  } else {
    const plain: [RegExp, FamilyRepeat][] = [
      [/(?<=\s)(?:täglich|jeden\s+tag|every\s+day|daily)(?=[\s,.!])/iu, 'daily'],
      [/(?<=\s)(?:alle\s+(?:zwei|2)\s+wochen|every\s+(?:two|2)\s+weeks)(?=[\s,.!])/iu, 'biweekly'],
      [/(?<=\s)(?:jede\s+woche|wöchentlich|every\s+week|weekly)(?=[\s,.!])/iu, 'weekly'],
      [/(?<=\s)(?:jeden\s+monat|monatlich|every\s+month|monthly)(?=[\s,.!])/iu, 'monthly'],
      [/(?<=\s)(?:jedes\s+jahr|jährlich|every\s+year|yearly)(?=[\s,.!])/iu, 'yearly'],
    ];
    for (const [pattern, kind] of plain)
      if (pattern.test(rest)) {
        repeat = kind;
        rest = rest.replace(pattern, ' ');
        break;
      }
  }

  const task = parseQuickTask(rest, {
    today: ctx.today,
    nowMinutes: ctx.nowMinutes,
    // Bei "jeden Dienstag 17 Uhr" zählt der Wochentag, nicht ob es heute schon später ist
    defaultDay: ctx.today,
    ignore: ['tags', 'priority'],
  });
  let day = task.day ?? ctx.today;
  if (days.length) while (!days.includes(isoDay(day))) day = str(num(day) + 1);

  // Längere Namen zuerst: "Anna-Lena" vor "Anna"
  let title = rest.trim() ? ` ${task.title} ` : ' ';
  const personIds: string[] = [];
  for (const p of [...ctx.people].sort((a, b) => b.name.length - a.name.length)) {
    const name = new RegExp(
      `(?<=[\\s,&])(?:(?:mit|für|with|for|und|and|&|\\+)\\s+)?${escape(p.name)}(?::|(?=[\\s,&]))`,
      'iu',
    );
    if (!name.test(title)) continue;
    personIds.push(p.id);
    title = title.replace(name, ' ');
  }
  title = title
    .replace(/\s+/g, ' ')
    .replace(/^(?:[\s,:&+]|(?:und|and)\s)+|[\s,:&+]+$/giu, '')
    .trim();
  return {
    title: title || text.trim(),
    // In der Reihenfolge der Familie, nicht nach Länge des Namens
    personIds: ctx.people.filter((p) => personIds.includes(p.id)).map((p) => p.id),
    day,
    startTime: task.time,
    // Ein Ende am nächsten Morgen kennt der Planer nicht
    endTime: task.time && task.endTime && task.endTime > task.time ? task.endTime : null,
    repeat,
    weekdays: days,
  };
}
