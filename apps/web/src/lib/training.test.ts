import { describe, expect, it } from 'vitest';
import { clock, countSets, nextOpen, parseDuration, parseNumber } from './training';

describe('Eingaben', () => {
  it('Zahlen mit Komma oder Punkt', () => {
    expect(parseNumber('62,5')).toBe(62.5);
    expect(parseNumber(' 5. ')).toBe(5);
    expect(parseNumber('-3')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('')).toBeNull();
  });
  it('Dauer als Minuten oder mit Doppelpunkt', () => {
    expect(parseDuration('25')).toBe(1500);
    expect(parseDuration('2,5')).toBe(150);
    expect(parseDuration('25:30')).toBe(1530);
    expect(parseDuration('1:05:00')).toBe(3900);
    for (const bad of ['', '0', '0:00', '5:75', 'x:10', '1:2:3:4'])
      expect(parseDuration(bad), bad).toBeNull();
  });
  it('Uhr und zurück', () => {
    expect(clock(45)).toBe('0:45');
    expect(clock(3900)).toBe('1:05:00');
    expect(parseDuration(clock(1530))).toBe(1530);
  });
});

describe('Ablauf', () => {
  const entry = (...done: boolean[]) => ({
    exercise: 'push_up',
    rest: 60,
    sets: done.map((d) => ({ reps: 10, done: d })),
  });
  it('nächster offener Satz, auch übersprungene Übungen kommen noch dran', () => {
    const entries = [entry(true, false), entry(true, true), entry(true, false)];
    expect(nextOpen(entries, 0)).toEqual({ entry: 0, set: 1 });
    expect(nextOpen(entries, 1)).toEqual({ entry: 2, set: 1 });
    expect(nextOpen([entry(false), entry(true)], 1)).toEqual({ entry: 0, set: 0 });
    expect(nextOpen([entry(true)], 0)).toBeNull();
    expect(nextOpen([], 0)).toBeNull();
    expect(countSets(entries)).toEqual({ done: 4, total: 6 });
  });
});
