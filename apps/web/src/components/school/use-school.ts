'use client';

import {
  isBreakLesson,
  isDateOnlyTitle,
  type RowDto,
  type SchoolAgendaDto,
  type SchoolAreaListItemDto,
  type SchoolGradesDto,
  type SchoolHolidayDto,
  type SchoolSubjectDto,
  type TimetableDto,
} from '@jotion/shared';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, type RefObject } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import type { LessonBlock } from '@/lib/timetable';
import { timeZone } from '../database/use-database';
import { addDays } from '../database/views/dates';

/** Alles unter ['school'] lädt bei Änderungen an Datenbanken neu (handleDatabaseEvent) */
export const schoolKeys = {
  all: ['school'] as const,
  areas: (ws: string) => ['school-areas', ws] as const,
  timetable: (area: string, from: string, to: string) =>
    ['school', 'timetable', area, from, to] as const,
  agenda: (area: string) => ['school', 'agenda', area] as const,
  grades: (area: string) => ['school', 'grades', area] as const,
};

export const useSchoolAreas = (ws: string) =>
  useQuery({
    queryKey: schoolKeys.areas(ws),
    queryFn: () => apiGet<SchoolAreaListItemDto[]>(`/workspaces/${ws}/school-areas`),
    staleTime: 5 * 60_000,
    retry: false,
  });

const timetableQuery = (areaId: string, from: string, to: string) => ({
  queryKey: schoolKeys.timetable(areaId, from, to),
  queryFn: () =>
    apiGet<TimetableDto>(
      `/school-areas/${areaId}/timetable?from=${from}&to=${to}&tz=${encodeURIComponent(timeZone())}`,
    ),
  staleTime: 60_000,
});

export const useTimetable = (areaId: string | undefined, from: string, to: string) =>
  useQuery({
    ...timetableQuery(areaId ?? '', from, to),
    enabled: Boolean(areaId),
    // Beim Blättern bleibt die Kopfzeile stehen
    placeholderData: (prev, q) => (q?.queryKey[2] === areaId ? prev : undefined),
  });

/** Eine Woche aus allen sichtbaren Bereichen Schule (meist genau einer) */
export function useSchoolWeek(ws: string, monday: string) {
  const areas = useSchoolAreas(ws).data ?? [];
  const plans = useQueries({
    queries: areas.map((a) => timetableQuery(a.id, monday, addDays(monday, 6))),
  });
  return areas.flatMap((a, i) => {
    const data = plans[i]?.data;
    return data ? [{ areaId: a.id, data }] : [];
  });
}

/** Beliebiger Zeitraum aus allen sichtbaren Bereichen Schule, in Abrufen zu höchstens 31 Tagen */
export function useSchoolRange(ws: string, from: string, to: string, enabled = true) {
  const areas = useSchoolAreas(ws).data ?? [];
  const parts: [string, string][] = [];
  for (let day = from; day <= to; day = addDays(day, 31)) {
    const end = addDays(day, 30);
    parts.push([day, end < to ? end : to]);
  }
  return useQueries({
    queries: areas.flatMap((a) =>
      parts.map(([start, end]) => ({ ...timetableQuery(a.id, start, end), enabled })),
    ),
    combine: (results) => ({
      hasSchool: areas.length > 0,
      plans: results.flatMap((r) => (r.data && enabled ? [r.data] : [])),
    }),
  });
}

export const useSchoolAgenda = (areaId: string | undefined) =>
  useQuery({
    queryKey: schoolKeys.agenda(areaId ?? ''),
    queryFn: () =>
      apiGet<SchoolAgendaDto>(
        `/school-areas/${areaId}/agenda?tz=${encodeURIComponent(timeZone())}`,
      ),
    enabled: Boolean(areaId),
    staleTime: 60_000,
  });

export const useSchoolGrades = (areaId: string) =>
  useQuery({
    queryKey: schoolKeys.grades(areaId),
    queryFn: () => apiGet<SchoolGradesDto>(`/school-areas/${areaId}/grades`),
    staleTime: 60_000,
    retry: false,
  });

function useSchoolMutation<V, R>(fn: (v: V) => Promise<R>, onDone?: (r: R, v: V) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => onDone?.(r, v),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: schoolKeys.all }),
  });
}

/** Hausaufgabe oder Klausur aus einer Stunde anlegen */
export const useCreateFromLesson = (
  areaId: string,
  onDone: (row: RowDto, v: { kind: 'homework' | 'exams' }) => void,
) =>
  useSchoolMutation(
    (v: { kind: 'homework' | 'exams'; lessonId: string; untilLessonId?: string; title: string }) =>
      apiPost<RowDto>(`/school-areas/${areaId}/${v.kind}`, {
        lessonId: v.lessonId,
        ...(v.untilLessonId ? { untilLessonId: v.untilLessonId } : {}),
        title: v.title,
      }),
    onDone,
  );

export const useSubjectColor = (areaId: string) =>
  useSchoolMutation((v: { subjectId: string; color: string | null }) =>
    apiPatch(`/school-areas/${areaId}`, { subjectColor: v }),
  );

/** Hausaufgabe abhaken (oder wieder öffnen) */
export const useHomeworkDone = (agenda: SchoolAgendaDto | undefined) =>
  useSchoolMutation((v: { id: string; done: boolean }) =>
    apiPatch(`/databases/${agenda!.databases.homework}/rows/${v.id}/properties`, {
      values: { [agenda!.doneProperty!]: v.done },
    }),
  );

export function useSchoolSync(ws: string, connectionId: string | undefined) {
  const t = useTranslations('school');
  return useSchoolMutation(
    () => apiPost(`/workspaces/${ws}/integrations/${connectionId}/sync`),
    () => toast.success(t('synced')),
  );
}

/** Aktuelle Zeit, alle 30 Sekunden neu (für "jetzt" und die Zeitlinie) */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const h = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(h);
  }, []);
  return now;
}

/** Breite eines Elements: Karten richten sich nach ihrem Platz, nicht nach dem Fenster */
export function useWidth(ref: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const o = new ResizeObserver(() => setWidth(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, [ref]);
  return width;
}

/** Uhrzeit aus Minuten seit Mitternacht */
export const clock = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const isBreakBlock = (b: LessonBlock) => isBreakLesson(b.title);

export function useSchoolFormat() {
  const t = useTranslations('school');
  const locale = useLocale();
  const day = (d: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).format(
      new Date(`${d}T12:00:00Z`),
    );
  return {
    day,
    /** Zeitraum ohne Wiederholungen, z. B. "21.–27. Dez." */
    range: (from: string, to: string, opts: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).formatRange(
        new Date(`${from}T12:00:00Z`),
        new Date(`${to}T12:00:00Z`),
      ),
    /** Ferien ohne Namen bekommen einen: "Ferien" oder "Schulfrei" */
    holiday: (h: SchoolHolidayDto) => {
      if (!isDateOnlyTitle(h.title)) return h.title.replace(/^\((.*)\)$/, '$1');
      const days = (Date.parse(h.end) - Date.parse(h.start)) / 86_400_000 + 1;
      return days > 4 ? t('holidays') : t('dayOff');
    },
    /** heute, morgen, sonst Wochentag und Datum */
    relative: (d: string, today: string) => {
      const diff = Math.round((Date.parse(d) - Date.parse(today)) / 86_400_000);
      if (diff === 0) return t('today');
      if (diff === 1) return t('tomorrow');
      if (diff === -1) return t('yesterday');
      return day(d, { weekday: 'short', day: 'numeric', month: 'numeric' });
    },
  };
}

export const subjectMap = (list: SchoolSubjectDto[] | undefined) =>
  new Map((list ?? []).map((s) => [s.id, s]));

/** Farben eines Fachs als CSS-Variablen (hell und dunkel) */
export function colorVars(color: string | undefined): { fg: string; bg: string } {
  if (color?.startsWith('#'))
    return { fg: color, bg: `color-mix(in srgb, ${color} 16%, var(--bg-elevated))` };
  const c = !color || color === 'default' ? 'gray' : color;
  return { fg: `var(--c-${c})`, bg: `var(--cb-${c})` };
}
