'use client';

import {
  gradeLabel,
  type CreateGradeInput,
  type CreateGradeSubjectInput,
  type GradeScale,
  type GradesDto,
  type UpdateGradeInput,
  type UpdateGradeProfileInput,
  type UpdateGradeSubjectInput,
} from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { schoolKeys } from '../../school/use-school';

export function useGrades(ws: string) {
  const qc = useQueryClient();
  // Unter "school": Änderungen an der Datenbank "Noten" laden auch den Notenmanager neu
  const key = [...schoolKeys.all, 'my-grades', ws];
  const query = useQuery({
    queryKey: key,
    queryFn: () => apiGet<GradesDto>(`/workspaces/${ws}/grades`),
  });
  const options = {
    onSuccess: () => qc.invalidateQueries({ queryKey: schoolKeys.all }),
    onError: (e: unknown) => {
      toast.error(errorMessage(e));
      void qc.invalidateQueries({ queryKey: key });
    },
  };
  const patch = (fn: (d: GradesDto) => GradesDto) =>
    qc.setQueryData<GradesDto>(key, (d) => (d ? fn(d) : d));

  const profile = useMutation({
    mutationFn: (v: UpdateGradeProfileInput) => apiPatch(`/workspaces/${ws}/grades`, v),
    ...options,
  });
  const createSubject = useMutation({
    mutationFn: (v: CreateGradeSubjectInput) =>
      apiPost<{ id: string }>(`/workspaces/${ws}/grade-subjects`, v),
    ...options,
  });
  const importSubjects = useMutation({
    mutationFn: () => apiPost<{ created: number }>(`/workspaces/${ws}/grade-subjects/import`),
    ...options,
  });
  const updateSubject = useMutation({
    mutationFn: ({ id, ...v }: UpdateGradeSubjectInput & { id: string }) =>
      apiPatch(`/grade-subjects/${id}`, v),
    // Ziel und Anteile wirken sofort auf die Rechnung
    onMutate: ({ id, ...v }) =>
      patch((d) => ({
        ...d,
        subjects: d.subjects.map((s) => (s.id === id ? { ...s, ...v } : s)),
      })),
    ...options,
  });
  const removeSubject = useMutation({
    mutationFn: (id: string) => apiDelete(`/grade-subjects/${id}`),
    ...options,
  });
  const createGrade = useMutation({
    mutationFn: ({ subjectId, ...v }: CreateGradeInput & { subjectId: string }) =>
      apiPost(`/grade-subjects/${subjectId}/grades`, v),
    ...options,
  });
  const updateGrade = useMutation({
    mutationFn: ({ subjectId, id, ...v }: UpdateGradeInput & { subjectId: string; id: string }) =>
      apiPatch(`/grade-subjects/${subjectId}/grades/${id}`, v),
    ...options,
  });
  const removeGrade = useMutation({
    mutationFn: ({ subjectId, id }: { subjectId: string; id: string }) =>
      apiDelete(`/grade-subjects/${subjectId}/grades/${id}`),
    ...options,
  });
  return {
    query,
    patch,
    profile,
    createSubject,
    importSubjects,
    updateSubject,
    removeSubject,
    createGrade,
    updateGrade,
    removeGrade,
  };
}
export type GradesApi = ReturnType<typeof useGrades>;

export function useGradeFormat(scale: GradeScale) {
  const locale = useLocale();
  return useMemo(() => {
    const average = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const one = new Intl.NumberFormat(locale, { minimumFractionDigits: 1 });
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    const day = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return {
      average: (v: number | null) => (v === null ? '-' : average.format(v)),
      oneDigit: (v: number) => one.format(v),
      number: (v: number) => number.format(v),
      /** "2+" oder die Zahl, wenn der Wert dazwischen liegt */
      grade: (v: number) => gradeLabel(v, scale) ?? number.format(v),
      day: (d: string | null) => (d ? day.format(new Date(`${d}T12:00:00Z`)) : '-'),
    };
  }, [locale, scale]);
}

export const primary =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-accent px-3 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 touch:h-10 [&_svg]:size-4';
export const secondary =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-[14px] hover:bg-hover disabled:opacity-50 touch:h-10 [&_svg]:size-4';
export const GREEN = 'var(--c-green)';
