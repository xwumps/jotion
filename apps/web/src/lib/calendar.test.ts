import type { DateValue, PlannerItemDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import {
  addMonths,
  fromFields,
  hiddenPerDay,
  isBar,
  lastDay,
  layoutBars,
  moveToTime,
  rangeOf,
  resizeToTime,
  segment,
  shiftStart,
  step,
  toFields,
  visibleDays,
} from './calendar';
import { withDate } from './planner';
import { placeBlocks } from './timetable';

const base = { key: '', title: '' } as PlannerItemDto;
const item = (key: string, date: Partial<DateValue>) => ({
  ...withDate(base, { end: null, hasTime: false, timeZone: null, start: '', ...date }),
  key,
});
/** Zeitpunkt in Ortszeit */
const at = (day: string, h: number, m = 0) => {
  const [y, mo, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, mo - 1, d, h, m).toISOString();
};

describe('Zeiträume', () => {
  it('Monat in ganzen Wochen ab Montag', () => {
    const days = visibleDays('month', '2027-02-10');
    expect(days).toHaveLength(28);
    expect(days[0]).toBe('2027-02-01');
    const may = visibleDays('month', '2027-05-31');
    expect([may[0], may.at(-1), may.length]).toEqual(['2027-04-26', '2027-06-06', 42]);
  });
  it('blättert Monate ohne Überlauf, die schmale Woche in drei Tagen', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(step('month', '2027-01-31', 1)).toBe('2027-02-01');
    expect(step('week', '2027-01-06', -1)).toBe('2026-12-30');
    expect(step('week', '2027-01-06', 1, true)).toBe('2027-01-09');
    expect(visibleDays('week', '2027-01-06', true)).toEqual([
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
    ]);
  });
});

describe('Balken', () => {
  const week = visibleDays('week', '2027-01-04');
  it('legt Überschneidungen in eigene Zeilen und füllt Lücken auf', () => {
    const bars = layoutBars(
      [
        item('kurz', { start: '2027-01-05' }),
        item('lang', { start: '2027-01-04', end: '2027-01-06' }),
        item('danach', { start: '2027-01-07' }),
        item('rein', { start: '2027-01-01', end: '2027-01-04' }),
        item('raus', { start: '2027-01-09', end: '2027-01-20' }),
        item('woanders', { start: '2027-02-09' }),
      ],
      week,
    );
    const by = Object.fromEntries(bars.map((b) => [b.key, b]));
    expect(Object.keys(by)).not.toContain('woanders');
    expect(by.rein).toMatchObject({ lane: 0, col: 0, span: 1, before: true, after: false });
    expect(by.lang).toMatchObject({ lane: 1, col: 0, span: 3 });
    expect(by.kurz).toMatchObject({ lane: 0, col: 1, span: 1 });
    expect(by.danach).toMatchObject({ lane: 0, col: 3, span: 1 });
    expect(by.raus).toMatchObject({ lane: 0, col: 5, span: 2, after: true });
    expect(hiddenPerDay(bars, 7, 1)).toEqual([1, 1, 1, 0, 0, 0, 0]);
  });
  it('ein Ende um Mitternacht belegt den nächsten Tag nicht', () => {
    const party = item('x', {
      start: at('2027-01-05', 20),
      end: at('2027-01-06', 0),
      hasTime: true,
    });
    expect(lastDay(party)).toBe('2027-01-05');
    expect(segment(party, '2027-01-05')).toEqual({ start: 1200, end: 1440 });
    expect(segment(party, '2027-01-06')).toBeNull();
  });
  it('ab 24 Stunden Dauer ist ein Eintrag mit Uhrzeit ein Balken, sonst geteilt', () => {
    const trip = { start: at('2027-01-05', 9), end: at('2027-01-06', 9), hasTime: true };
    expect(isBar(item('a', trip))).toBe(true);
    const night = item('b', { ...trip, end: at('2027-01-06', 2) });
    expect(isBar(night)).toBe(false);
    expect(segment(night, '2027-01-05')).toEqual({ start: 540, end: 1440 });
    expect(segment(night, '2027-01-06')).toEqual({ start: 0, end: 120 });
  });
});

describe('Zeitleiste', () => {
  it('stellt nur Überlappendes nebeneinander', () => {
    const placed = placeBlocks([
      { key: 'a', start: 540, end: 660 },
      { key: 'b', start: 600, end: 720 },
      { key: 'c', start: 660, end: 700 },
      { key: 'd', start: 720, end: 780 },
    ]);
    const by = Object.fromEntries(placed.map((p) => [p.key, p]));
    expect(by.a).toMatchObject({ left: 0, width: 50 });
    expect(by.b).toMatchObject({ left: 50, width: 50 });
    // c beginnt, wo a endet: gleiche Spur
    expect(by.c).toMatchObject({ left: 0, width: 50 });
    expect(by.d).toMatchObject({ left: 0, width: 100 });
  });
  it('verschiebt mit gleicher Dauer, auch über Mitternacht', () => {
    const d = {
      start: at('2027-01-05', 9),
      end: at('2027-01-05', 10, 30),
      hasTime: true,
      timeZone: null,
    };
    expect(moveToTime(d, '2027-01-07', -60)).toMatchObject({
      start: at('2027-01-06', 23),
      end: at('2027-01-07', 0, 30),
    });
  });
  it('die untere Kante bleibt nach dem Beginn', () => {
    const d = { start: at('2027-01-05', 9), end: null, hasTime: true, timeZone: null };
    expect(resizeToTime(d, '2027-01-05', 700).end).toBe(at('2027-01-05', 11, 40));
    expect(resizeToTime(d, '2027-01-05', 60).end).toBe(at('2027-01-05', 9, 15));
  });
  it('neue Einträge entstehen in beide Richtungen', () => {
    const day = '2027-01-05';
    expect(rangeOf({ day, minute: 660 }, { day, minute: 600 })).toMatchObject({
      start: at(day, 10),
      end: at(day, 11),
      hasTime: true,
    });
    expect(rangeOf({ day, minute: null }, { day: '2027-01-03', minute: null })).toMatchObject({
      start: '2027-01-03',
      end: day,
      hasTime: false,
    });
  });
});

describe('Felder', () => {
  it('der Beginn nimmt das Ende mit', () => {
    const f = toFields({
      start: at('2027-01-05', 22),
      end: at('2027-01-05', 23, 30),
      hasTime: true,
      timeZone: null,
    });
    const moved = shiftStart(f, '2027-01-06', 23 * 60);
    expect(moved).toMatchObject({
      startDay: '2027-01-06',
      endDay: '2027-01-07',
      from: 1380,
      to: 30,
    });
    expect(fromFields(moved)).toMatchObject({ end: at('2027-01-07', 0, 30) });
    expect(fromFields({ ...moved, endDay: '2027-01-06' })).toBeNull();
  });
  it('ganztägig bleibt ein Kalendertag', () => {
    const f = toFields({ start: '2027-03-28', end: null, hasTime: false, timeZone: null });
    expect(fromFields(f)).toEqual({
      start: '2027-03-28',
      end: null,
      hasTime: false,
      timeZone: null,
    });
  });
});
