import { describe, expect, it } from 'vitest';
import {
  focusBegun,
  focusDay,
  focusLeft,
  markFocusSent,
  mmss,
  nextPhase,
  unsentFocus,
  type FocusState,
} from './focus-timer';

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

  it('erkennt eine begonnene Fokus-Phase, auch angehalten', () => {
    expect(focusBegun(base)).toBe(false);
    expect(focusBegun({ ...base, endsAt: 1 })).toBe(true);
    expect(focusBegun({ ...base, left: 60_000 })).toBe(true);
    expect(focusBegun({ ...base, phase: 'break', endsAt: 1 })).toBe(false);
  });

  it('sendet Phasen mit Uhrzeit und alte Tagessummen einmal je Gerät', () => {
    const end = new Date(2027, 0, 4, 9, 30).getTime();
    const s = nextPhase(
      { ...base, endsAt: end, done: { '2027-01-04': 50, '2027-01-02': 25 } },
      end,
    );
    const sent = unsentFocus(s, 'abc');
    expect(sent).toEqual([
      { key: 'd:abc:2027-01-02', day: '2027-01-02', endedAt: null, minutes: 25 },
      { key: 'd:abc:2027-01-04', day: '2027-01-04', endedAt: null, minutes: 50 },
      { key: `s:${end}`, day: '2027-01-04', endedAt: new Date(end).toISOString(), minutes: 25 },
    ]);
    // Eine Phase, die während des Sendens endet, bleibt stehen
    const later = nextPhase({ ...s, phase: 'work', endsAt: end + 60_000 }, end + 60_000);
    const rest = markFocusSent(later, sent);
    expect(rest.done).toEqual({ '2027-01-04': 25 });
    expect(unsentFocus(rest, 'abc').map((e) => e.key)).toEqual([`s:${end + 60_000}`]);
    expect(unsentFocus(markFocusSent(s, sent), 'abc')).toEqual([]);
  });
});
