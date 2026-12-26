'use client';

import type { CreateHabitInput, HabitDto, UpdateHabitInput } from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, errorMessage } from '@/lib/api-client';

const pad = (n: number) => String(n).padStart(2, '0');
/** Kalendertag im Browser, `offset` Tage von heute entfernt */
export function localDay(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Heute; wechselt um Mitternacht mit, wenn die Seite offen bleibt */
export function useToday(): string {
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    const timer = setInterval(() => setToday(localDay()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}

export function useHabits(ws: string) {
  const key = ['habits', ws];
  const qc = useQueryClient();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const query = useQuery({
    queryKey: key,
    queryFn: () => apiGet<HabitDto[]>(`/workspaces/${ws}/habits?tz=${encodeURIComponent(tz)}`),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: key });
  const onError = (e: unknown) => {
    toast.error(errorMessage(e));
    refresh();
  };
  const patchList = (fn: (list: HabitDto[]) => HabitDto[]) =>
    qc.setQueryData<HabitDto[]>(key, (old) => (old ? fn(old) : old));

  const check = useMutation({
    mutationFn: (v: { id: string; day: string; done: boolean }) =>
      apiPut(`/habits/${v.id}/checks/${v.day}`, { done: v.done }),
    // Sofort anzeigen; der Haken ist die eine Sache, die man hier ständig tut
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      patchList((list) =>
        list.map((h) =>
          h.id === v.id
            ? {
                ...h,
                checks: v.done
                  ? [...new Set([...h.checks, v.day])].sort()
                  : h.checks.filter((d) => d !== v.day),
              }
            : h,
        ),
      );
    },
    onError,
  });
  const create = useMutation({
    mutationFn: (input: CreateHabitInput) => apiPost<HabitDto>(`/workspaces/${ws}/habits`, input),
    onSuccess: refresh,
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, ...patch }: UpdateHabitInput & { id: string }) =>
      apiPatch(`/habits/${id}`, patch),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/habits/${id}`),
    onSuccess: refresh,
    onError,
  });
  const order = useMutation({
    mutationFn: (ids: string[]) => apiPut(`/workspaces/${ws}/habits/order`, { ids }),
    onMutate: (ids) =>
      patchList((list) => ids.flatMap((id) => list.find((h) => h.id === id) ?? [])),
    onError,
  });
  return { query, check, create, update, remove, order };
}
