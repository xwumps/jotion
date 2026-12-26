import {
  birthdaysBetween,
  eventsOn,
  type CalendarSourceDto,
  type ContactBirthdayDto,
  type FamilyDto,
  type PlannerItemDto,
  type SchoolHolidayDto,
} from '@jotion/shared';
import { addDays } from '@/components/database/views/dates';
import { atMinute, minuteFromClock, withDate } from '@/lib/planner';

/** Kalender, die keine Datenbank sind */
export const SCHOOL = 'school';
export const TODOS = 'todos';
export const SHARED = 'shared';
/** Geburtstage aus der App Kontakte */
export const BIRTHDAYS = 'birthdays';
/** Termine aus dem Familienplaner */
export const FAMILY = 'family';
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
  [FAMILY]: 'orange',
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
  /** Termin der Familie: Tag, zu dem ein Klick führt */
  familyDay?: string;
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

/** Termine der Familie im gezeigten Zeitraum, je Tag einer; mehrtägige am Stück */
export function familyEntries(
  data: FamilyDto,
  from: string,
  to: string,
  source: string,
  color: string,
): Entry[] {
  const out: Entry[] = [];
  for (let day = from; day <= to; day = addDays(day, 1))
    for (const e of eventsOn(data.events, day)) {
      const long = e.repeat === 'none' && e.endDay;
      if (long && day !== e.day && day !== from) continue;
      const first = long ? e.day : day;
      const start = e.startTime ? minuteFromClock(e.startTime) : null;
      const end = e.endTime ? minuteFromClock(e.endTime) : null;
      const who = data.people.filter((p) => e.personIds.includes(p.id)).map((p) => p.name);
      out.push({
        ...withDate(
          EMPTY,
          start !== null && !long
            ? {
                start: atMinute(day, start),
                end: end !== null && end > start ? atMinute(day, end) : null,
                hasTime: true,
                timeZone: null,
              }
            : { start: first, end: e.endDay, hasTime: false, timeZone: null },
        ),
        key: `family|${e.id}|${first}`,
        title: who.length ? `${e.title} (${who.join(', ')})` : e.title,
        source,
        calendar: FAMILY,
        color,
        familyDay: day,
      });
    }
  return out;
}
