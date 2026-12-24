import { describe, expect, it } from 'vitest';
import { focusDay, focusLeft, mmss, nextPhase, type FocusState } from './focus-timer';

const base: FocusState = {
  phase: 'work',
  endsAt: null,
  left: 25 * 60_000,
  work: 25,
  rest: 5,
  task: '',
  done: {},
};

describe('Fokus-Timer', () => {
  it('rechnet die Restzeit aus dem Endzeitpunkt', () => {
    expect(focusLeft({ ...base, endsAt: 10_000 }, 4_000)).toBe(6_000);
    expect(focusLeft({ ...base, endsAt: 10_000 }, 20_000)).toBe(0);
    expect(focusLeft(base, 0)).toBe(25 * 60_000);
    expect(mmss(65)).toBe('1:05');
  });

  it('verbucht Arbeitszeit am Tag des Endes, Pausen zählen nicht', () => {
    const end = new Date(2027, 0, 4, 9, 30).getTime();
    const s = nextPhase({ ...base, endsAt: end }, end + 86_400_000);
    expect(s).toMatchObject({ phase: 'break', endsAt: null, left: 5 * 60_000 });
    expect(s.done).toEqual({ [focusDay(new Date(end))]: 25 });
    const back = nextPhase({ ...s, endsAt: end }, end);
    expect(back.phase).toBe('work');
    expect(back.done).toEqual(s.done);
  });
});
