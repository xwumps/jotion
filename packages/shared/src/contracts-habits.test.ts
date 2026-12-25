import { describe, expect, it } from 'vitest';
import { createHabitSchema, habitStats, isoWeekday } from './contracts-habits';

const ALL = [1, 2, 3, 4, 5, 6, 7];

describe('habitStats', () => {
  it('zählt bis heute, ein offener heutiger Tag unterbricht nicht', () => {
    const checks = ['2026-03-02', '2026-03-03', '2026-03-04'];
    expect(habitStats({ checks, weekdays: ALL }, '2026-03-05')).toMatchObject({ streak: 3 });
    expect(habitStats({ checks, weekdays: ALL }, '2026-03-06')).toMatchObject({
      streak: 0,
      best: 3,
    });
  });
  it('überspringt nicht geplante Tage', () => {
    // Freitag und Montag, dazwischen ein freies Wochenende
    const habit = { checks: ['2026-03-06', '2026-03-09'], weekdays: [1, 2, 3, 4, 5] };
    expect(habitStats(habit, '2026-03-09')).toEqual({ streak: 2, best: 2, rate: 1 });
  });
  it('Quote nur über geplante Tage seit dem ersten Haken', () => {
    const habit = { checks: ['2026-03-02', '2026-03-04'], weekdays: ALL };
    expect(habitStats(habit, '2026-03-05').rate).toBeCloseTo(2 / 3);
    expect(habitStats({ checks: [], weekdays: ALL }, '2026-03-05').rate).toBeNull();
  });
  it('Wochentage beginnen am Montag, doppelte fallen weg', () => {
    expect(isoWeekday('2026-03-01')).toBe(7);
    expect(createHabitSchema.parse({ name: ' Lesen ', weekdays: [5, 1, 5] })).toMatchObject({
      name: 'Lesen',
      weekdays: [1, 5],
    });
  });
});
