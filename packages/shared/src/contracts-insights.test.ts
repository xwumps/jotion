import { describe, expect, it } from 'vitest';
import {
  activityStreak,
  activityTotals,
  badges,
  BADGES,
  comparePeriods,
  dayXp,
  isoWeek,
  levelOf,
  levelStart,
  nextPeriod,
  periodRange,
  type ActivityDay,
} from './contracts-insights';

const d = (day: string, v: Partial<ActivityDay> = { pages: 1 }): ActivityDay => ({
  day,
  pages: 0,
  cards: 0,
  focus: 0,
  habits: 0,
  tasks: 0,
  created: 0,
  ...v,
});

describe('Rückblick: Serien', () => {
  it('zählt Tage in Folge, heute darf noch fehlen', () => {
    const days = [d('2026-12-28'), d('2026-12-30'), d('2026-12-31'), d('2027-01-01')];
    expect(activityStreak(days, '2027-01-01')).toEqual({ current: 3, best: 3 });
    expect(activityStreak(days, '2027-01-02')).toEqual({ current: 3, best: 3 });
    expect(activityStreak(days, '2027-01-03')).toEqual({ current: 0, best: 3 });
    expect(activityStreak([], '2027-01-03')).toEqual({ current: 0, best: 0 });
    // Leere Tage zählen nicht
    expect(activityStreak([d('2027-01-03', {})], '2027-01-03').current).toBe(0);
  });
});

describe('Rückblick: Zeiträume', () => {
  it('Woche und Monat', () => {
    expect(periodRange('week', '2027-01-03')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(periodRange('month', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(nextPeriod('month', '2026-12-01', 1)).toEqual({ from: '2027-01-01', to: '2027-01-31' });
    expect(nextPeriod('week', '2026-12-28', -1).from).toBe('2026-12-21');
  });
  it('Kalenderwoche über den Jahreswechsel', () => {
    expect(isoWeek('2027-01-01')).toEqual({ year: 2026, week: 53 });
    expect(isoWeek('2027-01-04')).toEqual({ year: 2027, week: 1 });
    expect(isoWeek('2024-12-31')).toEqual({ year: 2025, week: 1 });
  });
  it('vergleicht eine laufende Woche nur bis zum selben Tag', () => {
    const days = [d('2026-12-21'), d('2026-12-26', { cards: 9 }), d('2026-12-28', { cards: 2 })];
    const running = comparePeriods(days, 'week', '2026-12-29', '2026-12-29');
    expect(running.running).toBe(true);
    expect(running.now.cards).toBe(2);
    expect(running.before).toMatchObject({ cards: 0, pages: 1, active: 1 });
    expect(comparePeriods(days, 'week', '2026-12-29', '2027-02-01').before.cards).toBe(9);
    // Der 31. eines Monats hat im Vormonat keinen Partner
    expect(
      comparePeriods([d('2027-02-28')], 'month', '2027-03-30', '2027-03-30').before.pages,
    ).toBe(1);
  });
  it('summiert', () => {
    const days = [d('2026-12-01', { focus: 25 }), d('2026-12-02', { focus: 50, created: 1 })];
    expect(activityTotals(days)).toMatchObject({ focus: 75, created: 1, active: 2 });
    expect(activityTotals(days, '2026-12-02').focus).toBe(50);
  });
});

describe('Rückblick: Stufen und Abzeichen', () => {
  it('Punkte mit Obergrenze am Tag', () => {
    expect(dayXp(d('2026-12-01', { pages: 2, cards: 10, tasks: 1 }))).toBe(30);
    expect(dayXp(d('2026-12-01', { pages: 5000 }))).toBe(100);
  });
  it('Stufen beginnen genau an ihrer Grenze', () => {
    expect(levelOf(0)).toMatchObject({ level: 1, progress: 0, to: 100 });
    for (let l = 2; l <= 60; l++) {
      expect(levelOf(levelStart(l)).level).toBe(l);
      expect(levelOf(levelStart(l) - 1).level).toBe(l - 1);
    }
  });
  it('Abzeichen mit Fortschritt', () => {
    const list = badges(
      [d('2026-12-01', { pages: 12, cards: 1, focus: 130, habits: 1 })],
      '2026-12-01',
      { early: 5, journal: 3 },
    );
    expect(list).toHaveLength(24);
    expect(new Set(BADGES.map((b) => b[0])).size).toBe(24);
    const done = list.filter((b) => b.done).map((b) => b.id);
    expect(done).toEqual(['pages1', 'focus1', 'allround', 'focusDay', 'early']);
    expect(list.find((b) => b.id === 'pages2')).toMatchObject({ value: 12, goal: 100 });
  });
});
