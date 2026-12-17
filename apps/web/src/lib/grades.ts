import type { GradeScale } from '@jotion/shared';

/** Note, die bei der nächsten Arbeit für den Wunschschnitt nötig ist; null ohne gültige Eingaben */
export function neededGrade(
  stats: { sum: number; weightSum: number },
  target: number,
  weight: number,
): number | null {
  if (!(weight > 0) || !Number.isFinite(target)) return null;
  return (target * (stats.weightSum + weight) - stats.sum) / weight;
}

/** Ergebnis des Notenrechners: nötige Note, jede Note reicht oder nicht mehr erreichbar */
export function gradeVerdict(
  needed: number,
  scale: GradeScale,
): { kind: 'needed'; grade: number } | { kind: 'any' } | { kind: 'impossible' } {
  const [best, worst] = scale === '1-6' ? [1, 6] : [15, 0];
  const lowerIsBetter = scale === '1-6';
  if (lowerIsBetter ? needed < best : needed > best) return { kind: 'impossible' };
  if (lowerIsBetter ? needed >= worst : needed <= worst) return { kind: 'any' };
  return { kind: 'needed', grade: Math.round(needed * 100) / 100 };
}
