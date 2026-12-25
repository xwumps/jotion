import { describe, expect, it } from 'vitest';
import { formatInterval } from './interval';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

describe('formatInterval', () => {
  it('wählt eine lesbare Einheit', () => {
    const f = (ms: number) => formatInterval(ms, 'de').replace(/\s/g, ' ');
    expect(f(20_000)).toBe('1 Min.');
    expect(f(10 * MIN)).toBe('10 Min.');
    expect(f(DAY)).toBe('1 Tag');
    expect(f(8 * DAY)).toBe('8 Tage');
    expect(f(76 * DAY)).toBe('2,5 Monate');
    expect(f(365 * DAY)).toBe('1 Jahr');
  });
});
