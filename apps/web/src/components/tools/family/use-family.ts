'use client';

import type {
  FamilyChoreInput,
  FamilyDto,
  FamilyDuty,
  FamilyEventInput,
  FamilyNoteInput,
  FamilyPart,
  FamilyPersonInput,
  FamilyRewardInput,
} from '@jotion/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPost, apiPut, errorMessage } from '@/lib/api-client';
import { applyCheck } from '@/lib/family';
import { qk } from '@/lib/query-keys';

interface Inputs {
  people: FamilyPersonInput;
  events: FamilyEventInput;
  chores: FamilyChoreInput;
  rewards: FamilyRewardInput;
  notes: FamilyNoteInput;
}

export const useFamily = (ws: string, from: string, to: string, live = false) =>
  useQuery({
    queryKey: [...qk.family(ws), from, to],
    queryFn: () => apiGet<FamilyDto>(`/workspaces/${ws}/family?from=${from}&to=${to}`),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    // Wandansicht: läuft tagelang, auch nach einer verpassten Verbindung wieder aktuell
    ...(live && { refetchInterval: 5 * 60_000 }),
  });

export function useFamilyActions(ws: string) {
  const qc = useQueryClient();
  const key = qk.family(ws);
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const run = useMutation({
    mutationFn: (send: () => Promise<unknown>) => send(),
    onSettled: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  });
  const check = useMutation({
    mutationFn: (c: { duty: FamilyDuty; personId: string; done: boolean }) =>
      apiPost(`/family/chores/${c.duty.chore.id}/check`, {
        personId: c.personId,
        day: c.duty.day,
        done: c.done,
      }),
    onMutate: async (c) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueriesData<FamilyDto>(
        { queryKey: key },
        (d) => d && applyCheck(d, c.duty, c.personId, c.done),
      );
    },
    // Der Stand vom Server gilt, auch nach einem Fehler
    onSettled: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  });
  return {
    ws,
    busy: run.isPending,
    /** Anlegen (ohne ID) oder ändern */
    save: <P extends FamilyPart>(part: P, id: string | null, body: Inputs[P], done?: () => void) =>
      run.mutate(
        () =>
          id
            ? apiPut(`/family/${part}/${id}`, body)
            : apiPost(`/workspaces/${ws}/family/${part}`, body),
        { onSuccess: done },
      ),
    remove: (part: FamilyPart, id: string, done?: () => void) =>
      run.mutate(() => apiDelete(`/family/${part}/${id}`), { onSuccess: done }),
    /** Einen Tag aus der Reihe nehmen, mit `instead` durch einen eigenen Termin ersetzen */
    skip: (id: string, day: string, instead?: FamilyEventInput, done?: () => void) =>
      run.mutate(() => apiPost(`/family/events/${id}/skip`, { day, ...(instead && { instead }) }), {
        onSuccess: done,
      }),
    check: (duty: FamilyDuty, personId: string, done: boolean) =>
      check.mutate({ duty, personId, done }),
    redeem: (id: string, personId: string, done?: () => void) =>
      run.mutate(() => apiPost(`/family/rewards/${id}/redeem`, { personId }), { onSuccess: done }),
    undoRedeem: (id: string) => run.mutate(() => apiPost(`/family/redemptions/${id}/undo`, {})),
  };
}
export type FamilyActions = ReturnType<typeof useFamilyActions>;

/** Tage und Wochentage in der Sprache der Oberfläche */
export function useDayFormat() {
  const locale = useLocale();
  return useMemo(() => {
    const day = (d: string, o: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
    // Der 5. Januar 2026 ist ein Montag
    const weekday = (n: number, style: 'short' | 'long' | 'narrow') =>
      day(`2026-01-${String(4 + n).padStart(2, '0')}`, { weekday: style });
    const list = new Intl.ListFormat(locale, { type: 'conjunction' });
    return {
      day,
      weekday,
      long: (d: string) => day(d, { weekday: 'long', day: 'numeric', month: 'long' }),
      short: (d: string) => day(d, { weekday: 'short', day: 'numeric', month: 'short' }),
      list: (names: string[]) => list.format(names),
    };
  }, [locale]);
}
