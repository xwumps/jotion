import {
  abiTerms,
  convertAverage,
  convertGrade,
  overallAverage,
  subjectAverage,
  termKey,
  type AbiDto,
  type GradeDto,
  type GradesDto,
  type GradeScale,
  type GradeSubjectDto,
  schoolTerm,
} from '@jotion/shared';

/** Zeitraum: "all", ein Schuljahr ("2026/27") oder ein Halbjahr ("2026/27-1") */
export const inTerm = (g: Pick<GradeDto, 'day'>, term: string) =>
  term === 'all' || (g.day !== null && termKey(g.day).startsWith(term));

/** Halbjahre mit Noten und das laufende, neueste zuerst; dazu die Schuljahre */
export function termOptions(grades: readonly GradeDto[], today: string) {
  const terms = [
    ...new Set([termKey(today), ...grades.flatMap((g) => (g.day ? [termKey(g.day)] : []))]),
  ]
    .sort()
    .reverse();
  return { terms, years: [...new Set(terms.map((t) => t.slice(0, 7)))] };
}

export interface SubjectStats {
  subject: GradeSubjectDto;
  /** Noten des Zeitraums im gewählten System, älteste zuerst */
  grades: GradeDto[];
  average: number | null;
}

/** Vorauswahl: das laufende Schuljahr; ohne Noten darin oder mit Noten ohne Datum alles */
export function startTerm(grades: readonly GradeDto[], today: string): string {
  const year = schoolTerm(today).schoolYear;
  return grades.some((g) => inTerm(g, year)) && grades.every((g) => g.day) ? year : 'all';
}

/** Schnitt je Fach und gesamt, optional mit gedachten Noten */
export function gradeStats(
  data: Pick<GradesDto, 'scale' | 'subjects' | 'grades'>,
  term: string,
  extra: readonly GradeDto[] = [],
): { subjects: SubjectStats[]; average: number | null } {
  const subjects = data.subjects.map((subject) => {
    const grades = [...data.grades.filter((g) => inTerm(g, term)), ...extra]
      .filter((g) => g.subjectId === subject.id)
      .map((g) => ({
        ...g,
        value: convertGrade(g.value, g.scale, data.scale),
        scale: data.scale,
      }));
    return { subject, grades, average: subjectAverage(grades, subject.weights) };
  });
  return {
    subjects,
    average: overallAverage(subjects.filter((s) => s.subject.counts).map((s) => s.average)),
  };
}

/** Stand nach jedem Tag mit Noten: Schnitt aus allem bis dahin */
export function averageTrend(stats: readonly SubjectStats[]): { day: string; value: number }[] {
  const list = stats.filter((s) => s.subject.counts || stats.length === 1);
  const days = [...new Set(list.flatMap((s) => s.grades.flatMap((g) => g.day ?? [])))].sort();
  return days.flatMap((day) => {
    const value = overallAverage(
      list.map((s) =>
        subjectAverage(
          s.grades.filter((g) => g.day === null || g.day <= day),
          s.subject.weights,
        ),
      ),
    );
    return value === null ? [] : [{ day, value }];
  });
}

/** Punkte je Kurshalbjahr aus den Noten eines Fachs, gerundet; null ohne Noten */
export function termPoints(
  data: Pick<GradesDto, 'subjects' | 'grades'>,
  subjectId: string | null,
  start: string,
): (number | null)[] {
  const scale: GradeScale = '0-15';
  return abiTerms(start).map((term) => {
    const subject = data.subjects.find((s) => s.id === subjectId);
    if (!subject) return null;
    const average = subjectAverage(
      data.grades
        .filter((g) => g.subjectId === subject.id && inTerm(g, term))
        .map((g) => ({ ...g, value: convertAverage(g.value, g.scale, scale) })),
      subject.weights,
    );
    return average === null ? null : Math.round(average);
  });
}

/** Kurse mit eingesetzten Punkten: Eingetragenes geht vor, sonst zählt der Schnitt der Noten */
export function filledCourses(
  data: Pick<GradesDto, 'subjects' | 'grades'>,
  abi: AbiDto,
): AbiDto['courses'] {
  return abi.courses.map((c) => {
    const own = termPoints(data, c.subjectId, abi.start);
    return { ...c, points: c.points.map((p, i) => p ?? own[i]!) };
  });
}
