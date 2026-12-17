'use client';

import type {
  GradeScale,
  RowDto,
  SchoolContextDto,
  SchoolGradesDto,
  SchoolSubjectGradesDto,
} from '@jotion/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BookOpen, Calculator, ClipboardCheck, GraduationCap } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPost, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { gradeVerdict, neededGrade } from '@/lib/grades';
import { inputClass } from '../ui/field';

const btn =
  'inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 text-[13px] hover:bg-hover disabled:opacity-50';

/**
 * Bereich Schule auf einer Zeilenseite: in einer Stunde "Hausaufgabe" und "Klausur oder Test",
 * in einem Fach die Notenschnitte je Halbjahr und der Notenrechner. Bei Zeilen außerhalb eines
 * Schulbereichs zeigt die Komponente nichts.
 */
export function SchoolRowPanel({
  ws,
  rowId,
  editable,
}: {
  ws: string;
  rowId: string;
  editable: boolean;
}) {
  const ctx = useQuery({
    queryKey: ['school-context', rowId],
    queryFn: () => apiGet<{ area: SchoolContextDto | null }>(`/pages/${rowId}/school`),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const area = ctx.data?.area;
  if (!area) return null;
  if (area.role === 'lessons' && editable)
    return <LessonActions ws={ws} area={area} lessonId={rowId} />;
  if (area.role === 'subjects') return <SubjectGrades area={area} subjectId={rowId} />;
  return null;
}

function LessonActions({
  ws,
  area,
  lessonId,
}: {
  ws: string;
  area: SchoolContextDto;
  lessonId: string;
}) {
  const t = useTranslations('school');
  const router = useRouter();
  const create = useMutation({
    mutationFn: (kind: 'homework' | 'exams') =>
      apiPost<RowDto>(`/school-areas/${area.areaId}/${kind}`, {
        lessonId,
        title: kind === 'homework' ? t('homeworkTitle') : t('examTitle'),
      }),
    onSuccess: (row, kind) => {
      toast.success(kind === 'homework' ? t('homeworkCreated') : t('examCreated'));
      router.push(pageHref(ws, row.id));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="my-2 flex flex-wrap items-center gap-2" data-testid="school-lesson-actions">
      <button
        type="button"
        className={btn}
        onClick={() => create.mutate('homework')}
        disabled={create.isPending}
        data-testid="school-add-homework"
      >
        <BookOpen className="size-3.5" />
        {t('addHomework')}
      </button>
      <button
        type="button"
        className={btn}
        onClick={() => create.mutate('exams')}
        disabled={create.isPending}
        data-testid="school-add-exam"
      >
        <ClipboardCheck className="size-3.5" />
        {t('addExam')}
      </button>
    </div>
  );
}

function SubjectGrades({ area, subjectId }: { area: SchoolContextDto; subjectId: string }) {
  const t = useTranslations('school');
  const grades = useQuery({
    queryKey: ['school-grades', area.areaId],
    queryFn: () => apiGet<SchoolGradesDto>(`/school-areas/${area.areaId}/grades`),
  });
  const subject = grades.data?.subjects.find((s) => s.subjectId === subjectId);
  if (!subject) return null;
  return (
    <section
      className="my-3 flex flex-col gap-2 rounded-md border border-border px-3 py-2.5 text-[13px]"
      data-testid="school-grades"
    >
      <p className="flex items-center gap-1.5 text-[14px] font-medium">
        <GraduationCap className="size-4 text-fg-muted" />
        {t('average')}:{' '}
        <span data-testid="school-grade-average">
          {subject.average === null ? t('noGrades') : subject.average.toFixed(2)}
        </span>
        {subject.count > 0 && (
          <span className="font-normal text-fg-muted">
            ({t('gradeCount', { n: subject.count })})
          </span>
        )}
      </p>
      {subject.terms.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-fg-muted" data-testid="school-grade-terms">
          {subject.terms.map((term) => (
            <li key={`${term.schoolYear}-${term.term}`}>
              {t('term', { year: term.schoolYear, term: term.term })}:{' '}
              <span className="text-fg">{term.average?.toFixed(2) ?? '-'}</span> (
              {t('gradeCount', { n: term.count })})
            </li>
          ))}
        </ul>
      )}
      <GradeCalculator subject={subject} scale={grades.data!.gradeScale} />
    </section>
  );
}

function GradeCalculator({
  subject,
  scale,
}: {
  subject: SchoolSubjectGradesDto;
  scale: GradeScale;
}) {
  const t = useTranslations('school');
  const [target, setTarget] = useState('');
  const [weight, setWeight] = useState('1');
  const needed = neededGrade(
    subject,
    Number(target.replace(',', '.')),
    Number(weight.replace(',', '.')),
  );
  let result = '';
  if (target.trim() && needed !== null) {
    const v = gradeVerdict(needed, scale);
    result =
      v.kind === 'impossible'
        ? t('calcImpossible')
        : v.kind === 'any'
          ? t('calcAnyGrade')
          : t('calcNeeded', { grade: v.grade.toFixed(2) });
  }
  return (
    <div
      className="flex flex-col gap-1.5 border-t border-border pt-2"
      data-testid="school-calculator"
    >
      <p className="flex items-center gap-1.5 font-medium">
        <Calculator className="size-3.5 text-fg-muted" />
        {t('calculator')}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5">
          {t('targetAverage')}
          <input
            className={`${inputClass} h-7 w-20`}
            inputMode="decimal"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={scale === '1-6' ? '2,0' : '11'}
            data-testid="school-calc-target"
          />
        </label>
        <label className="inline-flex items-center gap-1.5">
          {t('nextWeight')}
          <input
            className={`${inputClass} h-7 w-16`}
            inputMode="decimal"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            data-testid="school-calc-weight"
          />
        </label>
      </div>
      {result && (
        <p className="text-fg" data-testid="school-calc-result">
          {result}
        </p>
      )}
    </div>
  );
}
