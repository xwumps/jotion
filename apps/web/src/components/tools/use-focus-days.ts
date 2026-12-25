'use client';

import type { FocusDaysDto } from '@jotion/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiGet, apiPost } from '@/lib/api-client';
import { syncFocus, type FocusState } from '@/lib/focus-timer';
import { qk } from '@/lib/query-keys';

const NONE: FocusDaysDto = {};

/** Fokus-Minuten je Tag vom Server, von allen Geräten */
export const useFocusDays = (): FocusDaysDto =>
  useQuery({
    queryKey: qk.focusDays,
    queryFn: () => apiGet<FocusDaysDto>('/focus-sessions'),
  }).data ?? NONE;

/** Schickt beendete Phasen an den Server, auch solche von vor der Umstellung */
export function useFocusSync(s: FocusState) {
  const qc = useQueryClient();
  const open = Object.keys(s.done).length > 0;
  const count = s.log?.length ?? 0;
  useEffect(() => {
    if (!open) return;
    void syncFocus(async (sessions) => {
      // Erst die neuen Summen zeigen, dann die lokalen entfernen: Die Zahl springt nicht zurück
      qc.setQueryData(qk.focusDays, await apiPost<FocusDaysDto>('/focus-sessions', { sessions }));
      void qc.invalidateQueries({ queryKey: qk.insights });
    });
  }, [open, count, qc]);
}
