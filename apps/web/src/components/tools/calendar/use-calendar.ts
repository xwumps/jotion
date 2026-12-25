'use client';

import type {
  CalendarDto,
  CalendarSourceDto,
  DatabaseDto,
  DateValue,
  PlannerItemDto,
  PropertyDto,
  RowDto,
} from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { withDate } from '@/lib/planner';
import { invalidateRows, timeZone } from '../../database/use-database';
import { refreshChanged, sendChange, type Change } from '../today/use-planner';

/** Beginnt mit 'agenda': Änderungen an Datenbanken laden auch diese Daten neu */
const calendarKey = (ws: string) => ['agenda', ws, 'calendar'] as const;

export const useCalendarRange = (ws: string, from: string, to: string) =>
  useQuery({
    queryKey: [...calendarKey(ws), from, to],
    queryFn: () =>
      apiGet<CalendarDto>(
        `/workspaces/${ws}/calendar?from=${from}&to=${to}&tz=${encodeURIComponent(timeZone())}`,
      ),
    staleTime: 30_000,
    // Beim Blättern bleibt stehen, was sich überschneidet
    placeholderData: (prev) => prev,
  });

/** Abhaken und Verschieben mit sofortiger Anzeige */
export function useCalendarChange(ws: string) {
  const qc = useQueryClient();
  const show = (c: Change) => {
    const next = 'done' in c ? { ...c.item, done: c.done } : withDate(c.item, c.date!);
    qc.setQueriesData<CalendarDto>(
      { queryKey: calendarKey(ws) },
      (old) => old && { ...old, items: [...old.items.filter((i) => i.key !== next.key), next] },
    );
  };
  const { mutate } = useMutation({
    mutationFn: (c: Change) => sendChange(c),
    onMutate: async (c) => {
      await qc.cancelQueries({ queryKey: calendarKey(ws) });
      show(c);
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      void qc.invalidateQueries({ queryKey: calendarKey(ws) });
    },
    onSuccess: (_, c) => refreshChanged(qc, ws, [c.item]),
  });
  return {
    mutate: (c: Change) => {
      // Sofort, nicht erst nach dem Abbrechen laufender Abrufe: sonst springt Gezogenes kurz zurück
      show(c);
      mutate(c);
    },
  };
}

/** Titel und Datum aus dem Fenster speichern */
export function useSaveEntry(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { item: PlannerItemDto; title: string; date: DateValue }) => {
      const { item, title, date } = v;
      if (item.kind === 'todo') await sendChange({ item, date });
      else
        await apiPatch(`/databases/${item.databaseId}/rows/${item.pageId}/properties`, {
          title,
          values: { [item.propertyId!]: date },
        });
    },
    onSuccess: async (_, { item, title, date }) => {
      qc.setQueriesData<CalendarDto>(
        { queryKey: calendarKey(ws) },
        (old) =>
          old && {
            ...old,
            items: old.items.map((i) => (i.key === item.key ? { ...withDate(i, date), title } : i)),
          },
      );
      refreshChanged(qc, ws, [item]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** Eintrag anlegen; ohne Kalender entsteht zuerst eine private Datenbank für Termine */
export function useCreateEntry(ws: string, names: { database: string; date: string }) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      calendar: Pick<CalendarSourceDto, 'id' | 'propertyId'> | null;
      title: string;
      date: DateValue;
    }) => {
      let target = v.calendar;
      if (!target) {
        const db = await apiPost<DatabaseDto>(`/workspaces/${ws}/databases`, {
          scope: 'PRIVATE',
          title: names.database,
        });
        const prop = await apiPost<PropertyDto>(`/databases/${db.id}/properties`, {
          name: names.date,
          type: 'date',
        });
        target = { id: db.id, propertyId: prop.id };
      }
      const row = await apiPost<RowDto>(`/databases/${target.id}/rows`, {
        title: v.title,
        values: { [target.propertyId]: v.date },
      });
      return { row, databaseId: target.id };
    },
    onSuccess: async ({ databaseId }) => {
      invalidateRows(qc, databaseId);
      // Der Entwurf bleibt stehen, bis der Eintrag geladen ist
      await qc.invalidateQueries({ queryKey: ['agenda', ws] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function useTrashEntry(ws: string) {
  const qc = useQueryClient();
  const refresh = (item: PlannerItemDto) => refreshChanged(qc, ws, [item]);
  const trash = useMutation({
    mutationFn: (item: PlannerItemDto) =>
      apiPost(`/databases/${item.databaseId}/rows/trash`, { rowIds: [item.pageId] }),
    onSuccess: (_, item) => {
      qc.setQueriesData<CalendarDto>(
        { queryKey: calendarKey(ws) },
        (old) => old && { ...old, items: old.items.filter((i) => i.pageId !== item.pageId) },
      );
      refresh(item);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const restore = useMutation({
    mutationFn: (item: PlannerItemDto) => apiPost(`/pages/${item.pageId}/restore`),
    onSuccess: (_, item) => refresh(item),
    onError: (e) => toast.error(errorMessage(e)),
  });
  return { trash, restore };
}
