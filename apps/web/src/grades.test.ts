import { describe, expect, it } from 'vitest';
import { gradeVerdict, neededGrade } from './lib/grades';

describe('Notenrechner', () => {
  it('rechnet die nötige Note aus gewichteter Summe und Gewichtung', () => {
    // bisher 2 und 3 (Summe 5, Gewicht 2), Ziel 2,0 mit einer einfach gewichteten Note: 1
    expect(neededGrade({ sum: 5, weightSum: 2 }, 2, 1)).toBe(1);
    // doppelt gewichtet: (2 * 4 - 5) / 2 = 1,5
    expect(neededGrade({ sum: 5, weightSum: 2 }, 2, 2)).toBe(1.5);
    expect(neededGrade({ sum: 5, weightSum: 2 }, 2, 0)).toBeNull();
    expect(neededGrade({ sum: 0, weightSum: 0 }, Number.NaN, 1)).toBeNull();
  });

  it('wertet je Notensystem aus', () => {
    expect(gradeVerdict(1.5, '1-6')).toEqual({ kind: 'needed', grade: 1.5 });
    expect(gradeVerdict(0.5, '1-6')).toEqual({ kind: 'impossible' });
    expect(gradeVerdict(6.5, '1-6')).toEqual({ kind: 'any' });
    expect(gradeVerdict(12, '0-15')).toEqual({ kind: 'needed', grade: 12 });
    expect(gradeVerdict(16, '0-15')).toEqual({ kind: 'impossible' });
    expect(gradeVerdict(-1, '0-15')).toEqual({ kind: 'any' });
  });
});
