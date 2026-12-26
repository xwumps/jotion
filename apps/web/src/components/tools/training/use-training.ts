'use client';

import {
  BUILTIN_EXERCISES,
  builtinExercise,
  type CreateActivityInput,
  type CreateTrainingExerciseInput,
  type CreateTrainingPlanInput,
  type ExerciseKind,
  type Muscle,
  type StartWorkoutInput,
  type TrainingActiveDto,
  type TrainingDto,
  type TrainingExerciseDto,
  type TrainingMetric,
  type TrainingPlanDto,
  type TrainingPointDto,
  type TrainingSet,
  type TrainingWorkoutDetailDto,
  type TrainingWorkoutDto,
  type UpdateTrainingExerciseInput,
  type UpdateWorkoutInput,
} from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, errorMessage } from '@/lib/api-client';
import { qk } from '@/lib/query-keys';
import { clock, sessionHref } from '@/lib/training';
import { localDay } from '../use-habits';

export const overviewKey = (ws: string) => [...qk.training(ws), 'overview'];

export const useTraining = (ws: string) =>
  useQuery({
    queryKey: overviewKey(ws),
    queryFn: () => apiGet<TrainingDto>(`/workspaces/${ws}/training`),
  });

export const useWorkout = (ws: string, id: string, enabled: boolean) =>
  useQuery({
    enabled,
    queryKey: [...qk.training(ws), 'workout', id],
    queryFn: () => apiGet<TrainingWorkoutDetailDto>(`/training/workouts/${id}`),
  });

export const useExerciseHistory = (ws: string, exercise: string) =>
  useQuery({
    enabled: !!exercise,
    queryKey: [...qk.training(ws), 'history', exercise],
    queryFn: () => apiGet<TrainingPointDto[]>(`/workspaces/${ws}/training/history/${exercise}`),
  });

export function useTrainingActions(ws: string) {
  const t = useTranslations('training');
  const qc = useQueryClient();
  const router = useRouter();
  const base = `/workspaces/${ws}/training`;
  const refresh = () => qc.invalidateQueries({ queryKey: qk.training(ws) });
  const onError = (e: unknown) => {
    toast.error(errorMessage(e));
    void refresh();
  };
  const common = { onSuccess: refresh, onError };

  const start = useMutation({
    mutationFn: (v: Omit<StartWorkoutInput, 'day'>) =>
      apiPost<TrainingActiveDto>(`${base}/start`, { ...v, day: localDay() }),
    onSuccess: (active) => {
      qc.setQueryData<TrainingDto>(overviewKey(ws), (d) => d && { ...d, active });
      void refresh();
      router.push(sessionHref(ws));
    },
    onError,
  });
  const goal = useMutation({
    mutationFn: (perWeek: number) => apiPut(`${base}/goal`, { perWeek }),
    ...common,
  });
  const addExercise = useMutation({
    mutationFn: (v: CreateTrainingExerciseInput) =>
      apiPost<TrainingExerciseDto>(`${base}/exercises`, v),
    ...common,
  });
  const editExercise = useMutation({
    mutationFn: ({ id, ...v }: UpdateTrainingExerciseInput & { id: string }) =>
      apiPatch(`/training/exercises/${id}`, v),
    ...common,
  });
  const removeExercise = useMutation({
    mutationFn: (id: string) => apiDelete(`/training/exercises/${id}`),
    ...common,
  });
  /** Ohne `id` entstehen neue Pläne, sonst wird der eine geändert */
  const savePlans = useMutation({
    mutationFn: async ({ id, plans }: { id?: string; plans: CreateTrainingPlanInput[] }) => {
      if (id) return void (await apiPatch(`/training/plans/${id}`, plans[0]));
      for (const plan of plans) await apiPost<TrainingPlanDto>(`${base}/plans`, plan);
      toast.success(t('planSaved', { name: plans.map((p) => p.name).join(', ') }));
    },
    ...common,
  });
  const removePlan = useMutation({
    mutationFn: (id: string) => apiDelete(`/training/plans/${id}`),
    ...common,
  });
  const log = useMutation({
    mutationFn: (v: CreateActivityInput) => apiPost<TrainingWorkoutDto>(`${base}/activities`, v),
    ...common,
  });
  const editWorkout = useMutation({
    mutationFn: ({ id, ...v }: UpdateWorkoutInput & { id: string }) =>
      apiPatch(`/training/workouts/${id}`, v),
    ...common,
  });
  const removeWorkout = useMutation({
    mutationFn: (id: string) => apiDelete(`/training/workouts/${id}`),
    ...common,
  });
  return {
    start,
    goal,
    addExercise,
    editExercise,
    removeExercise,
    savePlans,
    removePlan,
    log,
    editWorkout,
    removeWorkout,
  };
}
export type TrainingActions = ReturnType<typeof useTrainingActions>;

export interface Exercise {
  key: string;
  name: string;
  muscle: Muscle;
  kind: ExerciseKind;
  own: boolean;
}

/** Eingebaute und eigene Übungen mit Namen in der Sprache der Oberfläche */
export function useExercises(own: TrainingExerciseDto[] | undefined) {
  const t = useTranslations('training');
  const locale = useLocale();
  return useMemo(() => {
    const mine = new Map((own ?? []).map((e) => [e.id, e]));
    const get = (key: string): Exercise => {
      const built = builtinExercise(key);
      if (built) return { ...built, name: t(`names.${key}`), own: false };
      const e = mine.get(key);
      return {
        key,
        name: e?.name ?? t('unknown'),
        muscle: e?.muscle ?? 'full',
        kind: e?.kind ?? 'reps',
        own: true,
      };
    };
    const all = [
      ...BUILTIN_EXERCISES.map((e) => e.key),
      ...[...mine.values()].filter((e) => !e.archived).map((e) => e.id),
    ]
      .map(get)
      .sort((a, b) => a.name.localeCompare(b.name, locale));
    return { get, all };
  }, [own, t, locale]);
}
export type Exercises = ReturnType<typeof useExercises>;

/** Werte mit Einheit, in der Schreibweise der Sprache */
export function useTrainingFormat() {
  const t = useTranslations('training.units');
  const locale = useLocale();
  return useMemo(() => {
    const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    const short = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
    const number = (v: number) => nf.format(v);
    const kg = (v: number) => t('kg', { value: number(v) });
    const reps = (count: number) => t('reps', { count });
    const distance = (m: number) => t('km', { value: number(m / 1000) });
    const metric = (m: TrainingMetric, v: number) =>
      m === 'reps'
        ? reps(v)
        : m === 'seconds'
          ? clock(v)
          : m === 'meters'
            ? distance(v)
            : m === 'pace'
              ? t('pace', { value: clock(v) })
              : kg(v);
    const set = (kind: ExerciseKind, s: TrainingSet) => {
      if (kind === 'weight')
        return s.weight ? `${kg(s.weight)} × ${number(s.reps ?? 0)}` : reps(s.reps ?? 0);
      if (kind === 'reps') return reps(s.reps ?? 0);
      if (kind === 'time') return clock(s.seconds ?? 0);
      return [s.meters && distance(s.meters), s.seconds && clock(s.seconds)]
        .filter(Boolean)
        .join(' · ');
    };
    return {
      number,
      metric,
      set,
      distance,
      kg,
      day: (d: string) => short.format(new Date(`${d}T00:00:00Z`)),
      /** Länge eines Trainings, auf Minuten gerundet */
      length: (seconds: number) => {
        const min = Math.max(1, Math.round(seconds / 60));
        return min < 60
          ? t('minutes', { count: min })
          : t('hours', { hours: Math.floor(min / 60), minutes: min % 60 });
      },
    };
  }, [t, locale]);
}
