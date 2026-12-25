import type { DateValue, PlannerItemDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import {
  applyItem,
  atMinute,
  minutesOn,
  moveToDay,
  nextMonday,
  scheduleAt,
  weekNumber,
  withDate,
  withoutTime,
} from './planner';
import { minuteOf } from './timetable';

const allDay = (start: string, end: string | null = null): DateValue => ({
  start,
  end,
  hasTime: false,
  timeZone: null,
});
const timed = (day: string, from: number, to?: number): DateValue => ({
  start: atMinute(day, from),
  end: to === undefined ? null : atMinute(day, to),
  hasTime: true,
  timeZone: null,
});
const item = (over: Partial<PlannerItemDto>, date: DateValue): PlannerItemDto =>
  withDate(
    {
      key: 'a:b',
      kind: 'row',
      pageId: 'a',
      title: 'Aufgabe',
      icon: null,
      source: 'Aufgaben',
      databaseId: 'd',
      propertyId: 'b',
      propertyName: 'Fällig',
      blockId: null,
      date,
      day: '',
      endDay: '',
      done: false,
      check: { propertyId: 'c', on: true, off: false },
      canCheck: true,
      canEdit: true,
      ...over,
    },
    date,
  );

describe('Verschieben', () => {
  it('behält Dauer und Uhrzeit, auch über die Zeitumstellung', () => {
    expect(moveToDay(allDay('2026-12-24', '2026-12-26'), '2026-12-24', '2027-01-01')).toMatchObject(
      { start: '2027-01-01', end: '2027-01-03' },
    );
    const moved = moveToDay(timed('2026-10-24', 600, 660), '2026-10-24', '2026-10-26');
    expect(minuteOf(moved.start)).toBe(600);
    expect(minuteOf(moved.end!)).toBe(660);
  });

  it('legt auf eine Uhrzeit und wieder zurück', () => {
    const a = scheduleAt(allDay('2026-12-24'), '2026-12-25', 18 * 60 + 15);
    expect(a).toMatchObject({ hasTime: true, end: null });
    expect(minuteOf(a.start)).toBe(1095);
    const b = scheduleAt(timed('2026-12-24', 600, 690), '2026-12-25', 480);
    expect(Date.parse(b.end!) - Date.parse(b.start)).toBe(90 * 60_000);
    expect(withoutTime(b, '2026-12-25')).toEqual(allDay('2026-12-25'));
  });

  it('kennt Wochen', () => {
    expect(nextMonday('2026-12-24')).toBe('2026-12-28');
    expect(nextMonday('2026-12-28')).toBe('2027-01-04');
    expect(weekNumber('2026-12-24')).toBe(52);
    expect(weekNumber('2027-01-01')).toBe(53);
    expect(weekNumber('2027-01-04')).toBe(1);
  });
});

describe('Zeitleiste', () => {
  it('schneidet Einträge am Tag ab', () => {
    expect(minutesOn(item({}, timed('2026-12-24', 600)), '2026-12-24')).toEqual({
      start: 600,
      end: 660,
    });
    const long = item(
      {},
      {
        start: atMinute('2026-12-23', 1200),
        end: atMinute('2026-12-25', 60),
        hasTime: true,
        timeZone: null,
      },
    );
    expect(minutesOn(long, '2026-12-24')).toEqual({ start: 0, end: 1440 });
    expect(minutesOn(long, '2026-12-25')).toEqual({ start: 0, end: 60 });
  });
});

describe('applyItem', () => {
  const late = item({}, allDay('2026-12-20'));
  const data = { today: '2026-12-24', items: [], overdue: [late] };
  it('nimmt Erledigtes und Verschobenes aus Überfällig', () => {
    expect(applyItem(data, { ...late, done: true }).overdue).toEqual([]);
    const moved = applyItem(data, withDate(late, allDay('2026-12-24')));
    expect(moved.overdue).toEqual([]);
    expect(moved.items.map((i) => i.day)).toEqual(['2026-12-24']);
    expect(applyItem(moved, late).overdue).toHaveLength(1);
  });
});
