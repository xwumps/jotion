'use client';

import type {
  CreateLibraryHighlightInput,
  CreateLibraryItemInput,
  LibraryDto,
  LibraryHighlightDto,
  LibraryItemDetailDto,
  LibraryItemDto,
  LibrarySavedDto,
  UpdateLibraryItemInput,
} from '@jotion/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, errorMessage } from '@/lib/api-client';
import { libraryHref } from '@/lib/library';
import { qk } from '@/lib/query-keys';
import { localDay } from '../use-habits';

const itemKey = (ws: string, id: string) => [...qk.library(ws), 'item', id];
const listKey = (ws: string) => [...qk.library(ws), 'list'];

/** Übernimmt einen geänderten Eintrag sofort in Liste und Einzelansicht */
function patchItem(qc: QueryClient, ws: string, id: string, patch: Partial<LibraryItemDto>) {
  qc.setQueryData<LibraryDto>(
    listKey(ws),
    (d) => d && { ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) },
  );
  qc.setQueryData<LibraryItemDetailDto>(itemKey(ws, id), (d) => d && { ...d, ...patch });
}
const refreshCounts = (qc: QueryClient, ws: string) =>
  void qc.invalidateQueries({ queryKey: [...qk.library(ws), 'summary'] });

export const useLibrary = (ws: string, enabled = true) =>
  useQuery({
    enabled,
    queryKey: listKey(ws),
    queryFn: () => apiGet<LibraryDto>(`/workspaces/${ws}/library`),
  });

export const useLibraryItem = (ws: string, id: string) =>
  useQuery({
    queryKey: itemKey(ws, id),
    queryFn: () => apiGet<LibraryItemDetailDto>(`/library/${id}`),
    retry: false,
  });

export const useLibraryHighlights = (ws: string, enabled: boolean) =>
  useQuery({
    queryKey: [...qk.library(ws), 'highlights'],
    queryFn: () => apiGet<LibraryHighlightDto[]>(`/workspaces/${ws}/library/highlights`),
    enabled,
  });

/** Speichert Link oder Eintrag und bietet an, ihn zu öffnen */
export function useSaveItem(ws: string) {
  const t = useTranslations('library');
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: (input: CreateLibraryItemInput) =>
      apiPost<LibrarySavedDto>(`/workspaces/${ws}/library`, input),
    onSuccess: (item) => {
      toast.success(t(item.existing ? 'existing' : 'saved', { title: item.title }), {
        action: { label: t('open'), onClick: () => router.push(libraryHref(ws, item.id)) },
      });
      return qc.invalidateQueries({ queryKey: qk.library(ws) });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function useItemActions(ws: string) {
  const t = useTranslations('library');
  const qc = useQueryClient();
  const onError = (e: unknown) => {
    toast.error(errorMessage(e));
    void qc.invalidateQueries({ queryKey: qk.library(ws) });
  };

  const update = useMutation({
    mutationFn: ({ id, ...patch }: UpdateLibraryItemInput & { id: string }) =>
      apiPatch<LibraryItemDto>(`/library/${id}`, {
        ...patch,
        // Fertig wird man am eigenen Kalendertag, nicht an dem des Servers
        ...(!patch.finishedOn && patch.status === 'done' ? { finishedOn: localDay() } : {}),
      }),
    onMutate: ({ id, ...patch }) => patchItem(qc, ws, id, patch),
    onSuccess: (item) => {
      patchItem(qc, ws, item.id, item);
      refreshCounts(qc, ws);
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/library/${id}`),
    onSuccess: (_, id) => {
      qc.setQueryData<LibraryDto>(
        listKey(ws),
        (d) => d && { ...d, items: d.items.filter((i) => i.id !== id) },
      );
      refreshCounts(qc, ws);
    },
    onError,
  });
  const refetch = useMutation({
    mutationFn: (id: string) => apiPost<LibraryItemDetailDto>(`/library/${id}/fetch`),
    onSuccess: (item) => {
      qc.setQueryData(itemKey(ws, item.id), item);
      void qc.invalidateQueries({ queryKey: listKey(ws) });
      toast.success(t('refetched'));
    },
    onError,
  });
  const goal = useMutation({
    mutationFn: (v: { year: number; target: number | null }) =>
      apiPut(`/workspaces/${ws}/library/goal`, v),
    onSuccess: () => qc.invalidateQueries({ queryKey: listKey(ws) }),
    onError,
  });
  const refreshMarks = () => qc.invalidateQueries({ queryKey: qk.library(ws) });
  const mark = useMutation({
    /** Nacheinander: überlappende Stellen fasst der Server zusammen */
    mutationFn: async ({ id, marks }: { id: string; marks: CreateLibraryHighlightInput[] }) => {
      for (const m of marks) await apiPost(`/library/${id}/highlights`, m);
    },
    onSettled: refreshMarks,
    onError,
  });
  const unmark = useMutation({
    mutationFn: (v: { id: string; highlightId: string }) =>
      apiDelete(`/library/${v.id}/highlights/${v.highlightId}`),
    onSettled: refreshMarks,
    onError,
  });
  const makePage = useMutation({
    mutationFn: (id: string) => apiPost<{ pageId: string }>(`/library/${id}/page`),
    onSuccess: ({ pageId }, id) => {
      patchItem(qc, ws, id, { pageId });
      void qc.invalidateQueries({ queryKey: qk.sidebar(ws) });
    },
    onError,
  });
  return { update, remove, refetch, goal, mark, unmark, makePage };
}
