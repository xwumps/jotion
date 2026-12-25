import type { DateValue, PlannerItemDto } from '@jotion/shared';
import { addDays, dayNum, localDay, weekStart } from '../components/database/views/dates';
import { atMinute, scheduleAt, SNAP_MINUTES } from './planner';
import { minuteOf } from './timetable';

/** Kalender: Zeiträume, Lage der Einträge und Ziehen in der Ortszeit des Browsers, reine Funktionen */

export const CALENDAR_VIEWS = ['month', 'week', 'day', 'list'] as const;
export type CalendarViewId = (typeof CALENDAR_VIEWS)[number];

const DAY_MINUTES = 24 * 60;
/** So viele Tage zeigt die Liste auf einmal */
export const LIST_DAYS = 30;
/** Auf dem Handy zeigt die Woche drei Tage */
export const NARROW_DAYS = 3;

export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Gezeigte Tage einer Ansicht; der Monat beginnt und endet mit ganzen Wochen */
export function visibleDays(view: CalendarViewId, day: string, narrow = false): string[] {
  const list = (from: string, count: number) =>
    Array.from({ length: count }, (_, i) => addDays(from, i));
  if (view === 'day') return [day];
  if (view === 'list') return list(day, LIST_DAYS);
  if (view === 'week') return narrow ? list(day, NARROW_DAYS) : list(weekStart(day), 7);
  const first = `${day.slice(0, 7)}-01`;
  const from = weekStart(first);
  const last = addDays(addMonths(first, 1), -1);
  return list(from, Math.ceil((dayNum(last) - dayNum(from) + 1) / 7) * 7);
}

/** Einen Zeitraum vor oder zurück */
export function step(view: CalendarViewId, day: string, n: 1 | -1, narrow = false): string {
  if (view === 'month') return addMonths(`${day.slice(0, 7)}-01`, n);
  return addDays(day, n * { day: 1, week: narrow ? NARROW_DAYS : 7, list: LIST_DAYS }[view]);
}

type Dated = Pick<PlannerItemDto, 'date' | 'day' | 'endDay'>;

/** Ganztägige und mindestens einen Tag lange Einträge stehen als Balken über der Zeitleiste */
export const isBar = ({ date }: Dated): boolean =>
  !date.hasTime ||
  (date.end !== null && Date.parse(date.end) - Date.parse(date.start) >= DAY_MINUTES * 60_000);

/** Letzter Tag, den ein Eintrag wirklich belegt: bis Mitternacht zählt nicht zum nächsten Tag */
export function lastDay(item: Dated): string {
  const { date, day, endDay } = item;
  return date.hasTime && date.end && endDay > day && minuteOf(date.end) === 0
    ? addDays(endDay, -1)
    : endDay;
}

/** Teil eines Eintrags mit Uhrzeit an einem Tag, in Minuten seit Mitternacht */
export function segment(item: Dated, day: string): { start: number; end: number } | null {
  if (item.day > day || lastDay(item) < day) return null;
  const start = item.day < day ? 0 : minuteOf(item.date.start);
  const end = !item.date.end
    ? start + 60
    : lastDay(item) > day || item.endDay > day
      ? DAY_MINUTES
      : minuteOf(item.date.end);
  return { start, end: Math.min(DAY_MINUTES, Math.max(end, start + SNAP_MINUTES)) };
}

export interface Bar {
  /** Zeile, Spalte und Breite in Tagen */
  lane: number;
  col: number;
  span: number;
  /** Geht vor dem ersten bzw. nach dem letzten gezeigten Tag weiter */
  before: boolean;
  after: boolean;
}

/**
 * Einträge als Balken über aufeinanderfolgende Tage legen, ohne Überschneidung: früher Beginnendes
 * und Längeres zuerst, jeder in die oberste freie Zeile.
 */
export function layoutBars<T extends Dated>(items: T[], days: string[]): (T & Bar)[] {
  const first = days[0]!;
  const last = days[days.length - 1]!;
  const lanes: number[] = [];
  return items
    .map((item) => ({ item, end: lastDay(item) }))
    .filter(({ item, end }) => item.day <= last && end >= first)
    .sort(
      (a, b) =>
        a.item.day.localeCompare(b.item.day) ||
        b.end.localeCompare(a.end) ||
        Number(!isBar(a.item)) - Number(!isBar(b.item)) ||
        a.item.date.start.localeCompare(b.item.date.start),
    )
    .map(({ item, end }) => {
      const col = Math.max(0, dayNum(item.day) - dayNum(first));
      const to = Math.min(days.length - 1, dayNum(end) - dayNum(first));
      const free = lanes.findIndex((used) => used <= col);
      const lane = free < 0 ? lanes.length : free;
      lanes[lane] = to + 1;
      return {
        ...item,
        lane,
        col,
        span: to - col + 1,
        before: item.day < first,
        after: end > last,
      };
    });
}

/** Je Tag: wie viele Balken ab der Zeile `max` nicht mehr passen */
export function hiddenPerDay(bars: Bar[], days: number, max: number): number[] {
  return Array.from(
    { length: days },
    (_, i) => bars.filter((b) => b.lane >= max && b.col <= i && b.col + b.span > i).length,
  );
}

export const snap = (minute: number) => Math.round(minute / SNAP_MINUTES) * SNAP_MINUTES;

/** Eintrag auf Tag und Uhrzeit legen; Minuten vor 0 oder nach 24 Uhr zählen in den Nachbartag */
export function moveToTime(date: DateValue, day: string, minute: number): DateValue {
  const days = Math.floor(minute / DAY_MINUTES);
  return scheduleAt(date, addDays(day, days), minute - days * DAY_MINUTES);
}

/** Untere Kante gezogen: neues Ende, mindestens eine Viertelstunde nach dem Beginn */
export function resizeToTime(date: DateValue, day: string, minute: number): DateValue {
  const min = Date.parse(date.start) + SNAP_MINUTES * 60_000;
  const end = Math.max(min, Date.parse(atMinute(day, minute)));
  return { ...date, end: new Date(end).toISOString() };
}

/** Rechte Kante eines ganztägigen Balkens gezogen */
export const resizeToDay = (date: DateValue, day: string): DateValue => ({
  ...date,
  end: day > date.start ? day : null,
});

/** Neuer Eintrag aus zwei Punkten im Raster, in beliebiger Richtung gezogen */
export function rangeOf(
  a: { day: string; minute: number | null },
  b: { day: string; minute: number | null },
): DateValue {
  const [from, to] =
    a.day < b.day || (a.day === b.day && (a.minute ?? 0) <= (b.minute ?? 0)) ? [a, b] : [b, a];
  if (from.minute === null || to.minute === null)
    return {
      start: from.day,
      end: to.day > from.day ? to.day : null,
      hasTime: false,
      timeZone: null,
    };
  const start = atMinute(from.day, from.minute);
  return resizeToTime({ start, end: null, hasTime: true, timeZone: null }, to.day, to.minute);
}

/** Felder im Fenster: Tage und Uhrzeiten getrennt */
export interface DateFields {
  allDay: boolean;
  startDay: string;
  endDay: string;
  /** Minuten seit Mitternacht */
  from: number;
  to: number;
}

export function toFields(date: DateValue): DateFields {
  if (!date.hasTime)
    return {
      allDay: true,
      startDay: date.start,
      endDay: date.end ?? date.start,
      from: 9 * 60,
      to: 10 * 60,
    };
  const start = new Date(date.start);
  const end = date.end ? new Date(date.end) : new Date(start.getTime() + 60 * 60_000);
  return {
    allDay: false,
    startDay: localDay(start),
    endDay: localDay(end),
    from: minuteOf(start.toISOString()),
    to: minuteOf(end.toISOString()),
  };
}

/** null: Ende liegt vor dem Beginn */
export function fromFields(f: DateFields): DateValue | null {
  if (f.endDay < f.startDay) return null;
  if (f.allDay)
    return {
      start: f.startDay,
      end: f.endDay > f.startDay ? f.endDay : null,
      hasTime: false,
      timeZone: null,
    };
  const start = atMinute(f.startDay, f.from);
  const end = atMinute(f.endDay, f.to);
  return end > start ? { start, end, hasTime: true, timeZone: null } : null;
}

/** Beginn geändert: das Ende wandert mit, die Dauer bleibt */
export function shiftStart(f: DateFields, day: string, from: number): DateFields {
  const at = (d: string, m: number) => dayNum(d) * DAY_MINUTES + m;
  const end = at(day, from) + at(f.endDay, f.to) - at(f.startDay, f.from);
  return {
    ...f,
    startDay: day,
    from,
    endDay: new Date(Math.floor(end / DAY_MINUTES) * DAY_MINUTES * 60_000)
      .toISOString()
      .slice(0, 10),
    to: ((end % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES,
  };
}
