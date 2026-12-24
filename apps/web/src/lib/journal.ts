import type { JournalOpenDto } from '@jotion/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { toast } from 'sonner';
import { dayKey } from '@/components/ui/date-picker';
import { apiPost, errorMessage } from './api-client';
import { pageHref } from './format';
import { invalidateTree } from './hooks';

/** Öffnet die Tagesnotiz eines Tages (ohne Angabe: heute) und legt sie bei Bedarf an. */
export function useOpenDay(ws: string) {
  const qc = useQueryClient();
  const router = useRouter();
  return useCallback(
    async (day = dayKey(new Date())) => {
      try {
        const res = await apiPost<JournalOpenDto>(`/workspaces/${ws}/journal/${day}`);
        if (res.created) {
          invalidateTree(qc, ws);
          void qc.invalidateQueries({ queryKey: ['journal', ws] });
          // Nachbarn zeigen mit ihren Pfeilen auf die neue Notiz
          void qc.invalidateQueries({ queryKey: ['page'] });
        }
        router.push(pageHref(ws, res.pageId));
      } catch (err) {
        toast.error(errorMessage(err));
      }
    },
    [qc, router, ws],
  );
}
