'use client';

import type { InsightsDto, ReviewDto, ReviewPeriod } from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { invalidateTree } from '@/lib/hooks';
import { qk } from '@/lib/query-keys';
import { timeZone } from '../../database/use-database';

export const useInsights = () =>
  useQuery({
    queryKey: qk.insights,
    queryFn: () => apiGet<InsightsDto>(`/insights?tz=${encodeURIComponent(timeZone())}`),
    // Zahlen von eben sollen beim Öffnen stimmen
    staleTime: 0,
  });

export const useReview = (period: ReviewPeriod, day: string) =>
  useQuery({
    queryKey: [...qk.insights, 'review', period, day],
    queryFn: () =>
      apiGet<ReviewDto>(
        `/insights/review?period=${period}&day=${day}&tz=${encodeURIComponent(timeZone())}`,
      ),
    placeholderData: (prev) => prev,
  });

export function useShowLevels() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (showLevels: boolean) => apiPatch('/insights', { showLevels }),
    onMutate: (showLevels) =>
      qc.setQueryData<InsightsDto>(qk.insights, (d) => (d ? { ...d, showLevels } : d)),
    onError: (e) => {
      toast.error(errorMessage(e));
      void qc.invalidateQueries({ queryKey: qk.insights });
    },
  });
}

/** Rückblick als Seite anlegen (oder die vorhandene öffnen) */
export function useReviewPage(ws: string) {
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: (v: { period: ReviewPeriod; day: string }) =>
      apiPost<{ pageId: string; created: boolean }>(`/workspaces/${ws}/insights/review`, {
        ...v,
        tz: timeZone(),
      }),
    onSuccess: ({ pageId, created }) => {
      if (created) invalidateTree(qc, ws);
      router.push(pageHref(ws, pageId));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export const VIOLET = 'var(--c-purple)';
export const card = 'rounded-2xl border border-border p-4 sm:p-5';
