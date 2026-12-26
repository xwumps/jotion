import {
  birthdaysBetween,
  type CalendarSourceDto,
  type ContactBirthdayDto,
  type PlannerItemDto,
  type SchoolHolidayDto,
} from '@jotion/shared';
import { withDate } from '@/lib/planner';

/** Kalender, die keine Datenbank sind */
export const SCHOOL = 'school';
export const TODOS = 'todos';
export const SHARED = 'shared';
/** Geburtstage aus der App Kontakte */
export const BIRTHDAYS = 'birthdays';
/** Schlüssel des Entwurfs beim Anlegen */
export const DRAFT = 'draft';

/** Farben der Reihe nach vergeben, in der Reihenfolge der Anlage (IDs sind zeitlich sortiert) */
const PALETTE = ['blue', 'red', 'green', 'purple', 'orange', 'pink', 'yellow', 'brown'];
export const CALENDAR_COLORS = [...PALETTE, 'gray'];
const FIXED: Record<string, string> = {
  [SCHOOL]: 'yellow',
  [TODOS]: 'gray',
  [SHARED]: 'gray',
  [BIRTHDAYS]: 'pink',
};

export function calendarColors(
  calendars: CalendarSourceDto[],
  chosen: Record<string, string>,
): (id: string) => string {
  const order = calendars.map((c) => c.id).sort();
  return (id) => {
    const own = chosen[id];
    if (own && CALENDAR_COLORS.includes(own)) return own;
    return FIXED[id] ?? PALETTE[Math.max(0, order.indexOf(id)) % PALETTE.length]!;
  };
}

/** Eintrag mit seinem Kalender; ohne `item` steht er nur zur Ansicht da (Ferien, Entwurf) */
export interface Entry extends PlannerItemDto {
  calendar: string;
  color: string;
  holiday?: boolean;
  /** Geburtstag: Kontakt, zu dem ein Klick führt */
  contactId?: string;
}

export const calendarOf = (i: PlannerItemDto, known: ReadonlySet<string>): string =>
  i.kind === 'todo' ? TODOS : known.has(i.databaseId!) ? i.databaseId! : SHARED;

const EMPTY: PlannerItemDto = {
  key: DRAFT,
  kind: 'row',
  pageId: '',
  title: '',
  icon: null,
  source: '',
  databaseId: null,
  propertyId: null,
  propertyName: null,
  blockId: null,
  date: { start: '', end: null, hasTime: false, timeZone: null },
  day: '',
  endDay: '',
  done: false,
  check: null,
  canCheck: false,
  canEdit: false,
};

export const draftEntry = (date: PlannerItemDto['date'], title: string, color: string): Entry => ({
  ...withDate(EMPTY, date),
  title,
  calendar: DRAFT,
  color,
});

export const holidayEntry = (h: SchoolHolidayDto, title: string, color: string): Entry => ({
  ...withDate(EMPTY, { start: h.start, end: h.end, hasTime: false, timeZone: null }),
  key: `holiday|${h.start}|${h.end}|${h.title}`,
  title,
  calendar: SCHOOL,
  color,
  holiday: true,
});

/** Geburtstage eines Kontakts im gezeigten Zeitraum, jedes Jahr einer */
export const birthdayEntries = (
  c: ContactBirthdayDto,
  from: string,
  to: string,
  title: (age: number | null) => string,
  source: string,
  color: string,
): Entry[] =>
  birthdaysBetween(c.birthday, from, to).map(({ day, age }) => ({
    ...withDate(EMPTY, { start: day, end: null, hasTime: false, timeZone: null }),
    key: `birthday|${c.id}|${day}`,
    title: title(age),
    icon: { type: 'emoji', value: '🎂' },
    source,
    calendar: BIRTHDAYS,
    color,
    contactId: c.id,
  }));
