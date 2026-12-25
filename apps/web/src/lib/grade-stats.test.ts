import type { AbiDto, GradeDto, GradesDto, GradeSubjectDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import { averageTrend, filledCourses, gradeStats, termOptions, termPoints } from './grade-stats';

const subject = (id: string, more: Partial<GradeSubjectDto> = {}): GradeSubjectDto => ({
  id,
  name: id,
  color: 'green',
  weights: null,
  target: null,
  counts: true,
  schoolRowId: null,
  ...more,
});
let n = 0;
const grade = (subjectId: string, day: string | null, value: number, more = {}): GradeDto => ({
  id: String(n++),
  subjectId,
  day,
  value,
  scale: '1-6',
  kind: 'written',
  weight: 1,
  note: '',
  school: false,
  ...more,
});
const data: Pick<GradesDto, 'scale' | 'subjects' | 'grades'> = {
  scale: '1-6',
  subjects: [subject('m'), subject('d'), subject('ag', { counts: false })],
  grades: [
    grade('m', '2026-09-10', 2),
    grade('d', '2026-10-01', 3),
    grade('m', '2026-11-01', 4),
    grade('ag', '2026-11-02', 1),
    grade('m', '2027-03-01', 14, { scale: '0-15' }),
    grade('d', null, 1),
  ],
};

describe('Noten auswerten', () => {
  it('Schnitt je Zeitraum; Fächer ohne Wertung zählen nicht', () => {
    const term = gradeStats(data, '2026/27-1');
    expect(term.subjects.map((s) => s.average)).toEqual([3, 3, 1]);
    expect(term.average).toBe(3);
    // 14 Punkte sind eine 1; ohne Datum nur bei "alle"
    expect(gradeStats(data, '2026/27').subjects[0]!.average).toBe(2.33);
    expect(gradeStats(data, 'all').subjects[1]!.average).toBe(2);
    expect(gradeStats(data, '2026/27-1', [grade('m', '2026-12-01', 1)]).average).toBe(2.67);
  });

  it('Verlauf: Stand nach jedem Tag', () => {
    expect(averageTrend(gradeStats(data, '2026/27-1').subjects)).toEqual([
      { day: '2026-09-10', value: 2 },
      { day: '2026-10-01', value: 2.5 },
      { day: '2026-11-01', value: 3 },
    ]);
  });

  it('Halbjahre zur Auswahl', () => {
    expect(termOptions(data.grades, '2027-08-20')).toEqual({
      terms: ['2027/28-1', '2026/27-2', '2026/27-1'],
      years: ['2027/28', '2026/27'],
    });
  });

  it('Abi: leere Halbjahre kommen aus den Noten', () => {
    expect(termPoints(data, 'm', '2026/27')).toEqual([8, 14, null, null]);
    const abi: AbiDto = {
      start: '2026/27',
      courses: [
        {
          subjectId: 'm',
          name: 'm',
          advanced: true,
          points: [null, 9, null, 3],
          used: [true, true, true, true],
        },
      ],
      exams: [],
    };
    expect(filledCourses(data, abi)[0]!.points).toEqual([8, 9, null, 3]);
  });
});
