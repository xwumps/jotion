import type { DateValue, PlannerDto, PlannerItemDto } from '@jotion/shared';
import { addDays, dayNum, localDay } from '../components/database/views/dates';
import { minuteOf } from './timetable';

/** "Mein Tag": Tage und Uhrzeiten in der Ortszeit des Browsers rechnen, reine Funktionen */

/** Dauer eines Eintrags ohne Ende auf der Zeitleiste (wie im Kalender) */
export const DEFAULT_MINUTES = 60;
export const SNAP_MINUTES = 15;
const DAY_MINUTES = 24 * 60;

/** Zeitpunkt aus Kalendertag und Minuten seit Mitternacht (Ortszeit) */
export function atMinute(day: string, minute: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 0, minute).toISOString();
}

export const minuteFromClock = (s: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Datum auf einen anderen Tag legen; Uhrzeit (auch über die Zeitumstellung) und Dauer bleiben */
export function moveToDay(date: DateValue, from: string, to: string): DateValue {
  const days = dayNum(to) - dayNum(from);
  const shift = (s: string) => {
    if (!date.hasTime) return addDays(s, days);
    const d = new Date(s);
    d.setDate(d.getDate() + days);
    return d.toISOString();
  };
  return { ...date, start: shift(date.start), end: date.end ? shift(date.end) : null };
}

/** Eintrag auf eine Uhrzeit legen; hatte er schon eine, bleibt seine Dauer */
export function scheduleAt(date: DateValue, day: string, minute: number): DateValue {
  const start = atMinute(day, minute);
  const length = date.hasTime && date.end ? Date.parse(date.end) - Date.parse(date.start) : 0;
  return {
    start,
    end: length > 0 ? new Date(Date.parse(start) + length).toISOString() : null,
    hasTime: true,
    timeZone: date.timeZone,
  };
}

/** Uhrzeit entfernen, der Tag bleibt */
export const withoutTime = (date: DateValue, day: string): DateValue => ({
  start: day,
  end: null,
  hasTime: false,
  timeZone: date.timeZone,
});

/** Beginn und Ende eines Eintrags mit Uhrzeit an einem Tag, in Minuten seit Mitternacht */
export function minutesOn(item: PlannerItemDto, day: string): { start: number; end: number } {
  const start = item.day < day ? 0 : minuteOf(item.date.start);
  if (!item.date.end) return { start, end: Math.min(DAY_MINUTES, start + DEFAULT_MINUTES) };
  const end = item.endDay > day ? DAY_MINUTES : minuteOf(item.date.end);
  // Sehr kurze Termine bleiben anklickbar
  return { start, end: Math.min(DAY_MINUTES, Math.max(end, start + 20)) };
}

export const itemsOn = (items: PlannerItemDto[], day: string) =>
  items.filter((i) => i.day <= day && i.endDay >= day);

/** Einträge eines Tages: ganztägig, dann nach Uhrzeit, Erledigtes für sich */
export function splitDay(items: PlannerItemDto[], day: string) {
  const list = itemsOn(items, day);
  return { open: list.filter((i) => !i.done), done: list.filter((i) => i.done) };
}

/** Eintrag mit neuem Datum */
export function withDate(item: PlannerItemDto, date: DateValue): PlannerItemDto {
  const dayOf = (s: string) => (date.hasTime ? localDay(new Date(s)) : s.slice(0, 10));
  return { ...item, date, day: dayOf(date.start), endDay: dayOf(date.end ?? date.start) };
}

const order = (a: PlannerItemDto, b: PlannerItemDto) =>
  a.day.localeCompare(b.day) ||
  Number(a.date.hasTime) - Number(b.date.hasTime) ||
  a.date.start.localeCompare(b.date.start) ||
  a.title.localeCompare(b.title);

/** Geänderten Eintrag in die geladenen Daten einsetzen (sofortige Anzeige) */
export function applyItem(data: PlannerDto, item: PlannerItemDto): PlannerDto {
  const rest = data.items.filter((i) => i.key !== item.key);
  const late = item.endDay < data.today && !item.done && (item.check || item.kind === 'todo');
  const wasLate = data.overdue.some((i) => i.key === item.key);
  return {
    ...data,
    items: [...rest, item].sort(order),
    overdue: late
      ? wasLate
        ? data.overdue.map((i) => (i.key === item.key ? item : i))
        : [item, ...data.overdue]
      : data.overdue.filter((i) => i.key !== item.key),
  };
}

/** Montag nach dem Tag */
export function nextMonday(day: string): string {
  const dow = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(day, 7 - dow);
}

/** ISO-Kalenderwoche */
export function weekNumber(day: string): number {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
}
