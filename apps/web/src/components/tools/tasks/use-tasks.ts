'use client';

import type { DateValue, TaskDto, TasksDto } from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, errorMessage } from '@/lib/api-client';
import { withTaskDate } from '@/lib/tasks';
import { timeZone } from '../../database/use-database';
import { refreshChanged, sendChange } from '../today/use-planner';

/** Beginnt mit 'agenda': Änderungen an Datenbanken laden auch diese Daten neu */
const tasksKey = (ws: string) => ['agenda', ws, 'tasks'] as const;

export const useTasks = (ws: string, view: 'open' | 'done', enabled = true) =>
  useQuery({
    queryKey: [...tasksKey(ws), view],
    queryFn: () =>
      apiGet<TasksDto>(`/workspaces/${ws}/tasks?view=${view}&tz=${encodeURIComponent(timeZone())}`),
    staleTime: 30_000,
    enabled,
  });

export type TaskChange =
  { item: TaskDto; done: boolean } | { item: TaskDto; date: DateValue | null };
const changed = (c: TaskChange): TaskDto =>
  'done' in c
    ? { ...c.item, done: c.done, editedAt: new Date().toISOString() }
    : withTaskDate(c.item, c.date);

/** So viele Änderungen laufen bei Sammelaktionen gleichzeitig */
const PARALLEL = 6;

/** Abhaken und Verschieben (auch mehrere auf einmal) mit sofortiger Anzeige */
export function useChangeTasks(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (list: TaskChange[]) => {
      const queue = [...list];
      await Promise.all(
        Array.from({ length: PARALLEL }, async () => {
          for (let c = queue.shift(); c; c = queue.shift()) await sendChange(c);
        }),
      );
    },
    onMutate: async (list) => {
      await qc.cancelQueries({ queryKey: tasksKey(ws) });
      const next = list.map(changed);
      const keys = new Set(next.map((t) => t.key));
      for (const view of ['open', 'done'] as const)
        qc.setQueryData<TasksDto>(
          [...tasksKey(ws), view],
          (old) =>
            old && {
              ...old,
              tasks: [
                ...old.tasks.filter((t) => !keys.has(t.key)),
                ...next.filter((t) => t.done === (view === 'done')),
              ],
            },
        );
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      void qc.invalidateQueries({ queryKey: tasksKey(ws) });
    },
    onSuccess: (_, list) =>
      refreshChanged(
        qc,
        ws,
        list.map((c) => c.item),
      ),
  });
}
