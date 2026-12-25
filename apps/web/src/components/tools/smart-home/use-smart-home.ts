'use client';

import type {
  ConnectSmartHomeInput,
  SmartActionInput,
  SmartCatalogDto,
  SmartEntityDto,
  SmartFocus,
  SmartHistoryDto,
  SmartHomeDto,
  SmartHomeProblem,
} from '@jotion/shared';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import { apiDelete, ApiClientError, apiGet, apiPost, apiPut, errorMessage } from '@/lib/api-client';
import { onFocusPhase } from '@/lib/focus-timer';
import { qk } from '@/lib/query-keys';
import { applySmartAction } from '@/lib/smart-home';

const ACTING = ['smart-home-act'];
const SELECTING = ['smart-home-select'];
/** Abstand der Abfragen, solange die App oder Karte zu sehen ist */
const POLL = 10_000;

/** Grund eines Fehlers von Home Assistant, null bei allen anderen Fehlern */
export function smartProblem(err: unknown): SmartHomeProblem | null {
  const details = err instanceof ApiClientError ? err.details : null;
  return (details as { reason?: SmartHomeProblem } | null)?.reason ?? null;
}

function useProblemText() {
  const t = useTranslations('smartHome.problems');
  return useCallback(
    (err: unknown) => {
      const reason = smartProblem(err);
      return reason ? t(reason) : errorMessage(err);
    },
    [t],
  );
}

/** Stand des Zuhauses. `live` fragt regelmäßig nach, aber nur in einem sichtbaren Tab. */
export function useSmartHome(live = false) {
  const acting = useIsMutating({ mutationKey: ACTING }) > 0;
  return useQuery({
    queryKey: qk.smartHome,
    queryFn: () => apiGet<SmartHomeDto>('/smart-home'),
    staleTime: live ? 5_000 : 60_000,
    refetchInterval: (q) => {
      const home = q.state.data;
      if (!live || acting || !home?.entities.length || home.problem === 'auth') return false;
      return home.problem ? POLL * 3 : POLL;
    },
  });
}

export const useSmartHistory = (enabled: boolean) =>
  useQuery({
    queryKey: qk.smartHistory,
    queryFn: () => apiGet<SmartHistoryDto>('/smart-home/history'),
    enabled,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

export const useSmartCatalog = () =>
  useQuery({
    queryKey: qk.smartCatalog,
    queryFn: () => apiGet<SmartCatalogDto>('/smart-home/catalog'),
    staleTime: 0,
    retry: false,
  });

/** Gerät bedienen: Die Kachel reagiert sofort und springt bei einem Fehler zurück */
export function useSmartAct() {
  const qc = useQueryClient();
  const text = useProblemText();
  const patch = (id: string, fn: (e: SmartEntityDto) => SmartEntityDto) =>
    qc.setQueryData<SmartHomeDto>(qk.smartHome, (old) =>
      old ? { ...old, entities: old.entities.map((e) => (e.id === id ? fn(e) : e)) } : old,
    );
  return useMutation({
    mutationKey: ACTING,
    mutationFn: ({ entity, input }: { entity: SmartEntityDto; input: SmartActionInput }) =>
      apiPost(`/smart-home/entities/${entity.id}/action`, input),
    onMutate: async ({ entity, input }) => {
      await qc.cancelQueries({ queryKey: qk.smartHome });
      const before = qc
        .getQueryData<SmartHomeDto>(qk.smartHome)
        ?.entities.find((e) => e.id === entity.id);
      patch(entity.id, (e) => applySmartAction(e, input));
      return before;
    },
    onError: (err, { entity }, before) => {
      if (before) patch(entity.id, () => before);
      toast.error(text(err));
    },
    // Kurz warten: Lampen und Rollläden melden ihren neuen Stand etwas später
    onSuccess: () => {
      setTimeout(() => {
        if (!qc.isMutating({ mutationKey: ACTING }))
          void qc.invalidateQueries({ queryKey: qk.smartHome });
      }, 1_500);
    },
  });
}

export function useSmartHomeSettings() {
  const qc = useQueryClient();
  const text = useProblemText();
  const refresh = () => qc.invalidateQueries({ queryKey: qk.smartHome });
  const onError = (err: unknown) => {
    toast.error(text(err));
    void refresh();
  };
  const set = (fn: (old: SmartHomeDto) => SmartHomeDto) =>
    qc.setQueryData<SmartHomeDto>(qk.smartHome, (old) => (old ? fn(old) : old));

  const connect = useMutation({
    mutationFn: (input: ConnectSmartHomeInput) => apiPut('/smart-home/connection', input),
    onSuccess: refresh,
  });
  const disconnect = useMutation({
    mutationFn: () => apiDelete('/smart-home/connection'),
    onSuccess: refresh,
    onError,
  });
  /** Auswahl, Reihenfolge und Favoriten speichern; ersetzt die bisherige */
  const select = useMutation({
    mutationKey: SELECTING,
    // Nacheinander, damit die letzte Änderung gewinnt
    scope: { id: 'smart-home-select' },
    mutationFn: (entities: { id: string; favorite: boolean }[]) =>
      apiPut('/smart-home/entities', {
        entities: entities.map(({ id, favorite }) => ({ id, favorite })),
      }),
    onMutate: async (entities) => {
      await qc.cancelQueries({ queryKey: qk.smartHome });
      set((old) => ({
        ...old,
        entities: entities.flatMap(({ id, favorite }) => {
          const e = old.entities.find((x) => x.id === id);
          return e ? { ...e, favorite } : [];
        }),
      }));
    },
    onSuccess: async () => {
      // Wartet schon die nächste Änderung, zeigt die Oberfläche bereits deren Stand
      if (qc.isMutating({ mutationKey: SELECTING }) > 1) return;
      await refresh();
      void qc.invalidateQueries({ queryKey: qk.smartHistory });
    },
    onError,
  });
  const setFocus = useMutation({
    mutationFn: (focus: SmartFocus) => apiPut('/smart-home/focus', focus),
    onMutate: (focus) => set((old) => ({ ...old, focus })),
    onError,
  });
  return { connect, disconnect, select, setFocus };
}

/** Löst zu Beginn und Ende einer Fokus-Phase die gewählte Szene aus, falls es eine gibt */
export function useSmartFocus() {
  const qc = useQueryClient();
  const text = useProblemText();
  useEffect(
    () =>
      onFocusPhase((event) => {
        const home = qc.getQueryData<SmartHomeDto>(qk.smartHome);
        if (home && !home.focus[event]) return;
        apiPost('/smart-home/focus/run', { event })
          .then(() => qc.invalidateQueries({ queryKey: qk.smartHome }))
          .catch((err: unknown) => toast.error(text(err)));
      }),
    [qc, text],
  );
}
