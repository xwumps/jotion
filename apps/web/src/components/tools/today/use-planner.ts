'use client';

import type { DateValue, PlannerDto, PlannerItemDto } from '@jotion/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPut, errorMessage } from '@/lib/api-client';
import { applyItem, withDate } from '@/lib/planner';
import { invalidateRows, timeZone } from '../../database/use-database';
import { addDays } from '../../database/views/dates';

/** Beginnt mit 'agenda': Änderungen an Datenbanken laden auch diese Daten neu */
const plannerKey = (ws: string) => ['agenda', ws, 'planner'] as const;

/** Eine Woche ab Montag; Blättern zwischen ihren Tagen lädt nichts nach */
export const usePlannerWeek = (ws: string, monday: string) =>
  useQuery({
    queryKey: [...plannerKey(ws), monday],
    queryFn: () =>
      apiGet<PlannerDto>(
        `/workspaces/${ws}/planner?from=${monday}&to=${addDays(monday, 6)}&tz=${encodeURIComponent(timeZone())}`,
      ),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

/** Eintrag ohne sein Datum: Aufgaben ohne Datum bekommen so eines */
type Undated = Omit<PlannerItemDto, 'date' | 'day' | 'endDay'> & { day: string | null };
export type Change<T extends Undated = PlannerItemDto> =
  { item: T; done: boolean } | { item: T; date: DateValue | null };

const changed = (c: Change): PlannerItemDto =>
  'done' in c ? { ...c.item, done: c.done } : withDate(c.item, c.date!);

export function sendChange<T extends Undated>(c: Change<T>): Promise<unknown> {
  const { item } = c;
  if (item.kind === 'todo') {
    const url = `/pages/${item.pageId}/tasks/${encodeURIComponent(item.blockId!)}`;
    return 'done' in c
      ? apiPut(url, { checked: c.done })
      : apiPut(`${url}/date`, { from: item.day, to: c.date!.start });
  }
  const values =
    'done' in c
      ? { [item.check!.propertyId]: c.done ? item.check!.on : item.check!.off }
      : { [item.propertyId!]: c.date };
  return apiPatch(`/databases/${item.databaseId}/rows/${item.pageId}/properties`, { values });
}

/** Nach dem Speichern: Datenbanken und alle Ansichten mit Terminen laden neu */
export function refreshChanged(qc: QueryClient, ws: string, items: Undated[]): void {
  for (const id of new Set(items.map((i) => i.databaseId))) if (id) invalidateRows(qc, id);
  // To-dos stehen erst kurz nach dem Speichern der Seite in der Auswertung
  const wait = items.some((i) => i.kind === 'todo') ? 3000 : 0;
  setTimeout(() => void qc.invalidateQueries({ queryKey: ['agenda', ws] }), wait);
}

/** Abhaken und Verschieben mit sofortiger Anzeige */
export function useChangeItems(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (list: Change[]) => Promise.all(list.map((c) => sendChange(c))),
    onMutate: async (list) => {
      await qc.cancelQueries({ queryKey: plannerKey(ws) });
      qc.setQueriesData<PlannerDto>({ queryKey: plannerKey(ws) }, (old) =>
        old ? list.reduce((d, c) => applyItem(d, changed(c)), old) : old,
      );
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      void qc.invalidateQueries({ queryKey: plannerKey(ws) });
    },
    onSuccess: (_, list) =>
      refreshChanged(
        qc,
        ws,
        list.map((c) => c.item),
      ),
  });
}
