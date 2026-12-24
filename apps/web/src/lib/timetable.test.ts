import type { LessonState, TimetableLessonDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import { holidayOn, mergeLessons, placeBlocks, schoolHours } from './timetable';

let n = 0;
const at = (h: number, m: number) => new Date(2027, 0, 4, h, m).toISOString();
const lesson = (
  title: string,
  from: [number, number],
  to: [number, number],
  state: LessonState = 'normal',
): TimetableLessonDto => ({
  id: `l${++n}`,
  title,
  start: at(...from),
  end: at(...to),
  day: '2027-01-04',
  period: null,
  subjectId: title,
  state,
  teacher: '',
  room: 'R1',
  originalTeacher: '',
  originalRoom: '',
  substitution: '',
  info: '',
  homework: [],
  exams: [],
});

describe('Stundenplan', () => {
  it('fasst Doppelstunden zusammen, aber nicht über die große Pause oder bei anderem Status', () => {
    const b = mergeLessons([
      lesson('Englisch', [9, 45], [10, 25]),
      lesson('Englisch', [10, 30], [11, 10]),
      lesson('Englisch', [11, 35], [12, 15]),
      lesson('Mathe', [12, 20], [13, 0]),
      lesson('Mathe', [13, 5], [13, 45], 'cancelled'),
    ]);
    expect(b.map((x) => [x.title, x.start, x.end, x.lessons.length])).toEqual([
      ['Englisch', 585, 670, 2],
      ['Englisch', 695, 735, 1],
      ['Mathe', 740, 780, 1],
      ['Mathe', 785, 825, 1],
    ]);
  });

  it('legt den Ersatz breit neben die entfallenen Stunden', () => {
    const placed = placeBlocks(
      mergeLessons([
        lesson('Geo', [8, 0], [9, 20], 'cancelled'),
        lesson('Klassenrat', [8, 0], [11, 10], 'substitution'),
        lesson('Philo', [9, 45], [11, 10], 'cancelled'),
        lesson('Mathe', [11, 35], [13, 0]),
      ]),
    );
    const by = (t: string) => placed.find((p) => p.title === t)!;
    expect(by('Klassenrat').left).toBe(0);
    expect(by('Klassenrat').width).toBeGreaterThan(70);
    expect(by('Geo').left).toBe(by('Philo').left);
    expect(by('Geo').left).toBeCloseTo(by('Klassenrat').width);
    expect(by('Mathe')).toMatchObject({ left: 0, width: 100 });
  });

  it('Schulzeiten ohne Entfall und Mittagessen am Rand', () => {
    const b = mergeLessons([
      lesson('Geo', [8, 0], [9, 20], 'cancelled'),
      lesson('Mathe', [9, 45], [11, 10]),
      lesson('Mittagessen', [13, 5], [13, 45]),
    ]);
    expect(schoolHours(b, (x) => x.title === 'Mittagessen')).toEqual({ start: 585, end: 670 });
    expect(schoolHours([], () => false)).toBeNull();
  });

  it('nimmt für einen freien Tag die längsten Ferien', () => {
    const list = [
      { title: '1. Weihnachtstag', start: '2026-12-25', end: '2026-12-25' },
      { title: 'Weihnachtsferien', start: '2026-12-21', end: '2027-01-03' },
    ];
    expect(holidayOn('2026-12-25', list)?.title).toBe('Weihnachtsferien');
    expect(holidayOn('2027-01-04', list)).toBeUndefined();
  });
});
