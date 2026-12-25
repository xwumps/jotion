import { describe, expect, it } from 'vitest';
import {
  abiGrade,
  abiResult,
  abiTerms,
  bestCourses,
  convertAverage,
  convertGrade,
  createGradeSchema,
  GRADE_STEPS,
  gradeDistribution,
  gradeLabel,
  neededFor,
  overallAverage,
  schoolTerm,
  subjectAverage,
  updateGradeSchema,
  type AbiDto,
  type WeightedGrade,
} from './contracts-grades';

const g = (value: number, kind: WeightedGrade['kind'] = 'written', weight = 1) => ({
  value,
  kind,
  weight,
});

describe('Noten: Systeme', () => {
  it('kennt Plus und Minus von 1+ bis 6', () => {
    expect(GRADE_STEPS['1-6'].map((s) => `${s.label}=${s.value}`).join(' ')).toBe(
      '1+=0.7 1=1 1-=1.3 2+=1.7 2=2 2-=2.3 3+=2.7 3=3 3-=3.3 4+=3.7 4=4 4-=4.3 5+=4.7 5=5 5-=5.3 6=6',
    );
    expect(gradeLabel(1.7, '1-6')).toBe('2+');
    expect(gradeLabel(2.5, '1-6')).toBeNull();
  });

  it('rechnet hin und zurück ohne Verlust', () => {
    for (let p = 0; p <= 15; p++)
      expect(convertGrade(convertGrade(p, '0-15', '1-6'), '1-6', '0-15')).toBe(p);
    expect(convertGrade(5.8, '1-6', '0-15')).toBe(0);
    expect(convertAverage(2.5, '1-6', '0-15')).toBe(9.5);
    expect(convertAverage(9.5, '0-15', '1-6')).toBe(2.5);
  });

  it('prüft die Note gegen ihr System', () => {
    const base = { day: '2026-12-01', scale: '1-6' as const };
    expect(createGradeSchema.safeParse({ ...base, value: 6 }).success).toBe(true);
    expect(createGradeSchema.safeParse({ ...base, value: 12 }).success).toBe(false);
    expect(updateGradeSchema.safeParse({ value: 2 }).success).toBe(false);
    expect(updateGradeSchema.safeParse({ note: 'x' }).success).toBe(true);
  });
});

describe('Noten: Schnitt', () => {
  it('gewichtet einzelne Noten', () => {
    expect(subjectAverage([], null)).toBeNull();
    expect(subjectAverage([g(2), g(3)], null)).toBe(2.5);
    expect(subjectAverage([g(1, 'written', 2), g(4)], null)).toBe(2);
    expect(subjectAverage([g(1, 'written', 0)], null)).toBeNull();
  });

  it('gewichtet Arten; fehlende Arten fallen heraus', () => {
    const w = { written: 60, oral: 40, other: 0 };
    expect(subjectAverage([g(2), g(4), g(1, 'oral')], w)).toBe(2.2);
    expect(subjectAverage([g(3)], w)).toBe(3);
    expect(subjectAverage([g(3), g(6, 'other')], w)).toBe(3);
    expect(subjectAverage([g(6, 'other')], w)).toBeNull();
  });

  it('Gesamtschnitt ist das Mittel der Fächer', () => {
    expect(overallAverage([2, null, 3])).toBe(2.5);
    expect(overallAverage([null])).toBeNull();
  });

  it('Halbjahre und Verteilung', () => {
    expect(schoolTerm('2027-01-31')).toEqual({ schoolYear: '2026/27', term: 1 });
    expect(schoolTerm('2027-02-01')).toEqual({ schoolYear: '2026/27', term: 2 });
    expect(schoolTerm('2026-08-01')).toEqual({ schoolYear: '2026/27', term: 1 });
    expect(abiTerms('2099/00')).toEqual(['2099/00-1', '2099/00-2', '2100/01-1', '2100/01-2']);
    const d = gradeDistribution([0.7, 1.7, 2.3, 6], '1-6');
    expect(d.map((x) => x.count)).toEqual([1, 2, 0, 0, 0, 1]);
    expect(gradeDistribution([15, 0], '0-15').map((x) => x.key)).toHaveLength(16);
  });
});

describe('Was brauche ich?', () => {
  const next = { kind: 'written' as const, weight: 1, count: 1 };
  it('nennt die schlechteste Note, die noch reicht', () => {
    // (2 + 3 + x) / 3 <= 2,3 → x <= 1,9 → 2+
    expect(neededFor([g(2), g(3)], null, '1-6', 2.3, next)).toEqual({ kind: 'needed', value: 1.7 });
    expect(neededFor([g(8)], null, '0-15', 10, next)).toEqual({ kind: 'needed', value: 12 });
  });
  it('erkennt erreicht und unerreichbar', () => {
    expect(neededFor([g(1), g(1)], null, '1-6', 3, next)).toEqual({ kind: 'any' });
    expect(neededFor([g(5), g(5)], null, '1-6', 2, next)).toEqual({ kind: 'impossible' });
  });
  it('rechnet mit mehreren Arbeiten und Anteilen', () => {
    expect(neededFor([g(4)], null, '1-6', 2, { ...next, count: 2 })).toEqual({
      kind: 'needed',
      value: 1,
    });
    // Schriftlich 50 %, mündlich 1: Schnitt 2 heißt schriftlich 3
    expect(neededFor([g(1, 'oral')], { written: 50, oral: 50, other: 0 }, '1-6', 2, next)).toEqual({
      kind: 'needed',
      value: 3,
    });
    // Die Art zählt nicht: Die Note ändert nichts
    expect(
      neededFor([g(3)], { written: 100, oral: 0, other: 0 }, '1-6', 2, { ...next, kind: 'oral' }),
    ).toEqual({ kind: 'impossible' });
  });
});

describe('Abi-Rechner', () => {
  it('folgt der KMK-Tabelle', () => {
    for (const [e, n] of [
      [900, 1],
      [823, 1],
      [822, 1.1],
      [805, 1.1],
      [804, 1.2],
      [500, 2.8],
      [318, 3.9],
      [301, 3.9],
      [300, 4],
    ])
      expect([e, abiGrade(e!)]).toEqual([e, n]);
    expect(abiGrade(299)).toBeNull();
  });

  const course = (p: (number | null)[], advanced = false, used = [true, true, true, true]) => ({
    subjectId: null,
    name: 'Fach',
    advanced,
    points: p,
    used,
  });
  const exams = (p: number | null): AbiDto['exams'] =>
    Array.from({ length: 5 }, () => ({ name: '', points: p }));

  it('überall 10 Punkte sind 600 Punkte', () => {
    const r = abiResult({ courses: [course([10, 10, 10, 10], true)], exams: exams(10) });
    expect(r).toMatchObject({ block1: 400, block2: 200, total: 600, grade: 2.3, passed: true });
  });
  it('Leistungskurse zählen doppelt, nicht eingebrachte gar nicht', () => {
    const r = abiResult({
      courses: [
        course([15, null, null, null], true),
        course([6, 0, null, null], false, [true, false, true, true]),
      ],
      exams: exams(null),
    })!;
    // (2 * 15 + 6) / 3 = 12
    expect(r).toMatchObject({ block1: 480, block2: 240, courses: 2, zero: 0, assumed: 5 });
  });
  it('zu viele schwache Kurse: nicht bestanden', () => {
    const r = abiResult({ courses: [course([12, 12, 12, 4])], exams: exams(12) })!;
    expect(r).toMatchObject({ weak: 1, passed: false });
    expect(abiResult({ courses: [course([null, null, null, null])], exams: exams(1) })).toBeNull();
  });
  it('wählt die besten Kurse', () => {
    const courses = [course([3, 3, 3, 3], true), course([9, 5, null, 12]), course([10, 4, 4, 4])];
    expect(bestCourses(courses, 7)).toEqual([
      [true, true, true, true],
      [true, false, false, true],
      [true, false, false, false],
    ]);
  });
});
