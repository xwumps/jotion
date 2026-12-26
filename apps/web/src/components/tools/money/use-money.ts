'use client';

import type { MoneyCategoryDto, MoneyCurrency, MoneyDto, MoneyEntryDto } from '@jotion/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { qk } from '@/lib/query-keys';

export const GREEN = 'var(--c-green)';
/** Die Zeitzone entscheidet, was "heute" ist und welche Termine schon gebucht werden */
export const zone = () =>
  `tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;

type Part = 'entries' | 'accounts' | 'categories' | 'recurring' | 'goals' | 'debts';

export function useMoney(ws: string) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: qk.money(ws),
    queryFn: () => apiGet<MoneyDto>(`/workspaces/${ws}/money?${zone()}`),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: qk.money(ws) });
  const run = useMutation({
    mutationFn: (send: () => Promise<unknown>) => send(),
    // Stände, Budgets und Listen hängen zusammen, daher alles neu laden
    onSettled: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  });
  return {
    ws,
    query,
    busy: run.isPending,
    refresh,
    setup: (body: object) => run.mutate(() => apiPost(`/workspaces/${ws}/money`, body)),
    profile: (body: object, done?: () => void) =>
      run.mutate(() => apiPatch(`/workspaces/${ws}/money`, body), { onSuccess: done }),
    /** Anlegen (ohne ID) oder ändern; `done` bekommt die ID */
    save: (part: Part, id: string | null, body: object, done?: (id: string) => void) =>
      run.mutate(
        () =>
          id
            ? apiPatch(`/money/${part}/${id}?${zone()}`, body)
            : apiPost(`/workspaces/${ws}/money/${part}?${zone()}`, body),
        { onSuccess: (r) => done?.(id ?? (r as { id: string }).id) },
      ),
    remove: (part: Part, id: string, done?: () => void) =>
      run.mutate(() => apiDelete(`/money/${part}/${id}`), { onSuccess: done }),
    deposit: (id: string, amount: number, done?: () => void) =>
      run.mutate(() => apiPost(`/money/goals/${id}/deposits`, { amount }), { onSuccess: done }),
  };
}
export type MoneyApi = ReturnType<typeof useMoney>;

export function useEntries(ws: string, from: string, to: string) {
  return useQuery({
    queryKey: [...qk.money(ws), 'entries', from, to],
    queryFn: () => apiGet<MoneyEntryDto[]>(`/workspaces/${ws}/money/entries?from=${from}&to=${to}`),
    placeholderData: keepPreviousData,
  }).data;
}

export function useMoneyFormat(currency: MoneyCurrency) {
  const locale = useLocale();
  return useMemo(() => {
    const money = new Intl.NumberFormat(locale, { style: 'currency', currency });
    const signed = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      signDisplay: 'exceptZero',
    });
    const whole = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    });
    const plain = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      useGrouping: false,
    });
    const date = (o: Intl.DateTimeFormatOptions) => {
      const f = new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' });
      return (day: string) => f.format(new Date(`${day}T12:00:00Z`));
    };
    const month = date({ month: 'long', year: 'numeric' });
    const monthName = date({ month: 'long' });
    const monthShort = date({ month: 'short' });
    return {
      money: (cents: number) => money.format(cents / 100),
      signed: (cents: number) => signed.format(cents / 100),
      whole: (cents: number) => whole.format(cents / 100),
      /** Für Eingabefelder: "12,50" */
      input: (cents: number | null | undefined) => (cents ? plain.format(cents / 100) : ''),
      day: date({ day: 'numeric', month: 'short', year: 'numeric' }),
      dayShort: date({ day: 'numeric', month: 'short' }),
      weekday: date({ weekday: 'long', day: 'numeric', month: 'long' }),
      month: (m: string) => month(`${m}-01`),
      monthName: (m: string) => monthName(`${m}-01`),
      monthShort: (m: string) => monthShort(`${m}-01`),
      symbol:
        money.formatToParts(0).find((p) => p.type === 'currency')?.value ?? (currency as string),
    };
  }, [locale, currency]);
}
export type MoneyFormat = ReturnType<typeof useMoneyFormat>;

export const byId = <T extends { id: string }>(list: T[], id: string | null) =>
  list.find((x) => x.id === id);
export const expenses = (list: MoneyCategoryDto[]) => list.filter((c) => c.kind === 'expense');
