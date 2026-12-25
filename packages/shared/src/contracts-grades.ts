/** Noten: persönlicher Notenmanager. Alle Rechnungen als reine Funktionen für Web und Tests. */
import { z } from 'zod';
import { OPTION_COLORS } from './contracts-database';
import { GRADE_SCALES, type GradeScale } from './contracts-integrations';
import { SUBJECT_COLORS } from './school';

export const GRADE_KINDS = ['written', 'oral', 'other'] as const;
export type GradeKind = (typeof GRADE_KINDS)[number];
export const MAX_GRADE_SUBJECTS = 100;

const POINTS = [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
/** Punkte in Note: 15 = 1+ (0,7), 14 = 1, 13 = 1- (1,3) ... 1 = 5- (5,3), 0 = 6 */
const pointsToGrade = (p: number) => (p <= 0 ? 6 : Math.round(((17 - p) / 3) * 10) / 10);

/** Wählbare Noten je System, beste zuerst */
export const GRADE_STEPS: Record<GradeScale, { value: number; label: string }[]> = {
  '1-6': POINTS.map((p) => ({
    value: pointsToGrade(p),
    label: p === 0 ? '6' : `${Math.round((17 - p) / 3)}${['', '+', '-'][(p + 1) % 3]}`,
  })),
  '0-15': POINTS.map((p) => ({ value: p, label: String(p) })),
};
export const gradeRange = (scale: GradeScale): [min: number, max: number] =>
  scale === '1-6' ? [0.7, 6] : [0, 15];
const round = (n: number, digits = 2) => Math.round((n + 1e-9) * 10 ** digits) / 10 ** digits;

/** Note in das andere System umrechnen (übliche KMK-Zuordnung) */
export function convertGrade(value: number, from: GradeScale, to: GradeScale): number {
  if (from === to) return value;
  if (to === '1-6') return pointsToGrade(value);
  return Math.min(15, Math.max(0, Math.round(17 - 3 * value)));
}
/** Schnitt umrechnen, ohne auf ganze Punkte zu runden */
export function convertAverage(value: number, from: GradeScale, to: GradeScale): number {
  if (from === to) return value;
  const n = to === '1-6' ? (17 - value) / 3 : 17 - 3 * value;
  const [min, max] = gradeRange(to);
  return round(Math.min(max, Math.max(min, n)));
}

/** "2+" für 1,7; null, wenn der Wert zwischen den üblichen Noten liegt */
export const gradeLabel = (value: number, scale: GradeScale) =>
  GRADE_STEPS[scale].find((s) => Math.abs(s.value - value) < 0.04)?.label ?? null;

/** a ist besser als b oder gleich gut */
export const reaches = (a: number, b: number, scale: GradeScale) =>
  scale === '1-6' ? a <= b + 1e-9 : a >= b - 1e-9;

export type KindWeights = Record<GradeKind, number>;
export interface WeightedGrade {
  value: number;
  weight: number;
  kind: GradeKind;
}

/**
 * Schnitt eines Fachs. Ohne Anteile zählt jede Note mit ihrem Gewicht; mit Anteilen wird erst je
 * Art gemittelt. Arten ohne Note fallen heraus, die übrigen Anteile gelten dann im Verhältnis.
 */
export function subjectAverage(
  grades: readonly WeightedGrade[],
  weights: KindWeights | null,
): number | null {
  const mean = (list: readonly WeightedGrade[]) => {
    const w = list.reduce((s, g) => s + g.weight, 0);
    return w > 0 ? list.reduce((s, g) => s + g.value * g.weight, 0) / w : null;
  };
  if (!weights) {
    const m = mean(grades);
    return m === null ? null : round(m);
  }
  let sum = 0;
  let total = 0;
  for (const kind of GRADE_KINDS) {
    const m = weights[kind] > 0 ? mean(grades.filter((g) => g.kind === kind)) : null;
    if (m === null) continue;
    sum += m * weights[kind];
    total += weights[kind];
  }
  return total > 0 ? round(sum / total) : null;
}

/** Mittel der Fachschnitte */
export function overallAverage(averages: readonly (number | null)[]): number | null {
  const list = averages.filter((a): a is number => a !== null);
  return list.length ? round(list.reduce((a, b) => a + b, 0) / list.length) : null;
}

export type NeededGrade =
  /** Schlechteste Note, mit der das Ziel noch erreicht wird */
  { kind: 'needed'; value: number } | { kind: 'any' } | { kind: 'impossible' };

/** Welche Note ist in den nächsten `count` Arbeiten (je mit `weight`) für den Zielschnitt nötig? */
export function neededFor(
  grades: readonly WeightedGrade[],
  weights: KindWeights | null,
  scale: GradeScale,
  target: number,
  next: { kind: GradeKind; weight: number; count: number },
): NeededGrade {
  const steps = [...GRADE_STEPS[scale]].reverse();
  for (const [i, { value }] of steps.entries()) {
    const more = Array.from({ length: next.count }, () => ({ ...next, value }));
    const avg = subjectAverage([...grades, ...more], weights);
    if (avg !== null && reaches(avg, target, scale))
      return i === 0 ? { kind: 'any' } : { kind: 'needed', value };
  }
  return { kind: 'impossible' };
}

/** Halbjahr eines Tages: August bis Januar das erste, Februar bis Juli das zweite */
export function schoolTerm(day: string): { schoolYear: string; term: 1 | 2 } {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const start = month >= 8 ? year : year - 1;
  const schoolYear = `${start}/${String((start + 1) % 100).padStart(2, '0')}`;
  return { schoolYear, term: month >= 2 && month <= 7 ? 2 : 1 };
}
export const termKey = (day: string) => {
  const t = schoolTerm(day);
  return `${t.schoolYear}-${t.term}`;
};
/** Vier Halbjahre der Qualifikationsphase ab einem Schuljahr */
export function abiTerms(startYear: string): string[] {
  const y = Number(startYear.slice(0, 4));
  const year = (n: number) => `${n}/${String((n + 1) % 100).padStart(2, '0')}`;
  return [`${year(y)}-1`, `${year(y)}-2`, `${year(y + 1)}-1`, `${year(y + 1)}-2`];
}

/** Verteilung auf ganze Noten (1 bis 6) oder Punkte (15 bis 0), beste zuerst */
export function gradeDistribution(values: readonly number[], scale: GradeScale) {
  const keys = scale === '1-6' ? [1, 2, 3, 4, 5, 6] : POINTS;
  const at = (v: number) =>
    // 2+ (1,7) und 2- (2,3) gehören beide zur 2; 1,5 rundet wie üblich zur 2
    scale === '1-6' ? Math.min(6, Math.max(1, Math.round(v))) : Math.round(v);
  return keys.map((key) => ({ key, count: values.filter((v) => at(v) === key).length }));
}

// ---------------------------------------------------------------- Abi-Rechner

const points = z.number().int().min(0).max(15).nullable();
export const abiSchema = z
  .object({
    /** Schuljahr des ersten Kurshalbjahrs, z. B. "2026/27" */
    start: z.string().regex(/^\d{4}\/\d{2}$/),
    courses: z
      .array(
        z
          .object({
            /** Fach aus dem Notenmanager: leere Halbjahre kommen aus den Noten */
            subjectId: z.uuid().nullable(),
            name: z.string().trim().min(1).max(120),
            /** Leistungskurs, zählt doppelt */
            advanced: z.boolean(),
            points: z.array(points).length(4),
            /** Halbjahr wird eingebracht */
            used: z.array(z.boolean()).length(4),
          })
          .strict(),
      )
      .max(24),
    exams: z.array(z.object({ name: z.string().trim().max(120), points }).strict()).length(5),
  })
  .strict();
export type AbiDto = z.output<typeof abiSchema>;

export interface AbiResult {
  /** Punkte aus den Kursen (höchstens 600) und aus den Prüfungen (höchstens 300) */
  block1: number;
  block2: number;
  total: number;
  /** Durchschnittsnote, null unter 300 Punkten */
  grade: number | null;
  /** Eingebrachte Kurse mit Punkten, darunter unter 5 Punkten und mit 0 Punkten */
  courses: number;
  weak: number;
  zero: number;
  /** Prüfungen ohne Eintrag, gerechnet mit dem Mittel der Kurse */
  assumed: number;
  passed: boolean;
}

/** Gesamtpunkte in Durchschnittsnote: N = 17/3 - E/180, abgeschnitten, bestens 1,0 (KMK-Tabelle) */
export function abiGrade(total: number): number | null {
  if (total < 300) return null;
  return Math.max(10, Math.floor((10_200 - 10 * total) / 180)) / 10;
}

/**
 * Block I: 40 * P / S (Leistungskurse doppelt), Block II: fünf Prüfungen vierfach. `courses` mit
 * schon eingesetzten Punkten aus den Noten. null ohne einen einzigen Kurs.
 */
export function abiResult(abi: Pick<AbiDto, 'courses' | 'exams'>): AbiResult | null {
  const list = abi.courses.flatMap((c) =>
    c.points.flatMap((p, i) => (c.used[i] && p !== null ? [{ p, f: c.advanced ? 2 : 1 }] : [])),
  );
  const s = list.reduce((n, c) => n + c.f, 0);
  if (!s) return null;
  const mean = list.reduce((n, c) => n + c.p * c.f, 0) / s;
  const block1 = Math.round(40 * mean);
  const assumed = abi.exams.filter((e) => e.points === null).length;
  const block2 = Math.round(4 * abi.exams.reduce((n, e) => n + (e.points ?? mean), 0));
  const total = block1 + block2;
  const weak = list.filter((c) => c.p < 5).length;
  const zero = list.filter((c) => c.p === 0).length;
  const passed =
    block1 >= 200 && block2 >= 100 && zero === 0 && weak <= Math.floor(list.length * 0.2);
  return {
    block1,
    block2,
    total,
    grade: abiGrade(total),
    courses: list.length,
    weak,
    zero,
    assumed,
    passed,
  };
}

/** Günstigste Auswahl: Leistungskurse immer, dazu die besten übrigen Halbjahre bis `max` Kurse */
export function bestCourses(courses: AbiDto['courses'], max: number): boolean[][] {
  const used = courses.map((c) => c.points.map((p) => c.advanced && p !== null));
  let left = max - used.flat().filter(Boolean).length;
  const rest = courses
    .flatMap((c, ci) =>
      c.advanced ? [] : c.points.flatMap((p, i) => (p === null ? [] : [{ p, ci, i }])),
    )
    .sort((a, b) => b.p - a.p);
  for (const { ci, i } of rest) {
    if (left-- <= 0) break;
    used[ci]![i] = true;
  }
  return used;
}

// ---------------------------------------------------------------- Verträge

const scale = z.enum(GRADE_SCALES);
const share = z.number().int().min(0).max(100);
const kindWeights = z
  .object({ written: share, oral: share, other: share })
  .strict()
  .refine((w) => w.written + w.oral + w.other > 0, 'Mindestens eine Art muss zählen');
const color = z.enum([...new Set([...SUBJECT_COLORS, ...OPTION_COLORS])]);
const day = z.iso.date();
const subjectShape = {
  name: z.string().trim().min(1).max(120),
  color,
  weights: kindWeights.nullable(),
  target: z.number().min(0).max(15).nullable(),
  counts: z.boolean(),
};

export const updateGradeProfileSchema = z
  .object({ scale, abi: abiSchema.nullable() })
  .partial()
  .strict();
export type UpdateGradeProfileInput = z.input<typeof updateGradeProfileSchema>;

export const createGradeSubjectSchema = z
  .object({
    ...subjectShape,
    color: color.default('green'),
    weights: subjectShape.weights.default(null),
    target: subjectShape.target.default(null),
    counts: z.boolean().default(true),
  })
  .strict();
export type CreateGradeSubjectInput = z.input<typeof createGradeSubjectSchema>;
export const updateGradeSubjectSchema = z.object(subjectShape).partial().strict();
export type UpdateGradeSubjectInput = z.input<typeof updateGradeSubjectSchema>;

const gradeShape = {
  day,
  value: z.number().min(0).max(15),
  scale,
  kind: z.enum(GRADE_KINDS),
  weight: z.number().min(0).max(100),
  note: z.string().trim().max(500),
};
const inRange = (g: { value?: number; scale?: GradeScale }) =>
  g.value === undefined ||
  (g.scale !== undefined && g.value >= gradeRange(g.scale)[0] && g.value <= gradeRange(g.scale)[1]);
const RANGE_ERROR = { message: 'Die Note passt nicht zum Notensystem', path: ['value'] };
export const createGradeSchema = z
  .object({
    ...gradeShape,
    kind: gradeShape.kind.default('written'),
    weight: gradeShape.weight.default(1),
    note: gradeShape.note.default(''),
  })
  .strict()
  .refine(inRange, RANGE_ERROR);
export type CreateGradeInput = z.input<typeof createGradeSchema>;
/** Eine neue Note kommt immer mit ihrem System */
export const updateGradeSchema = z
  .object(gradeShape)
  .partial()
  .strict()
  .refine(inRange, RANGE_ERROR);
export type UpdateGradeInput = z.input<typeof updateGradeSchema>;

export interface GradeSubjectDto {
  id: string;
  name: string;
  /** Farbname oder Hex-Wert eines Fachs aus dem Bereich Schule */
  color: string;
  weights: KindWeights | null;
  target: number | null;
  counts: boolean;
  /** Fach im Bereich Schule: Name, Farbe und Noten kommen von dort */
  schoolRowId: string | null;
}
export interface GradeDto extends WeightedGrade {
  /** Bei Noten aus dem Bereich Schule die ID der Zeile */
  id: string;
  subjectId: string;
  /** null nur bei Noten aus dem Bereich Schule ohne Datum */
  day: string | null;
  scale: GradeScale;
  note: string;
  /** Steht in der Datenbank "Noten" des Bereichs Schule */
  school: boolean;
}
export interface GradesDto {
  scale: GradeScale;
  abi: AbiDto | null;
  subjects: GradeSubjectDto[];
  grades: GradeDto[];
  school: {
    /** Fächer im Bereich Schule, die hier noch fehlen */
    missing: number;
    /** Den Bereich können auch andere sehen: Neue Noten bleiben dann hier */
    shared: boolean;
  };
}
