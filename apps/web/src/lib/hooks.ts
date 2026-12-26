'use client';

import type {
  FavoriteDto,
  MovePageInput,
  PageCover,
  PageDto,
  PageIcon,
  PageScope,
  PageSettings,
  PageTreeNodeDto,
  RealtimeEvent,
  RecentPageDto,
} from '@jotion/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from './api-client';
import { pageHref } from './format';
import { qk } from './query-keys';
import { handleDatabaseEvent } from '../components/database/use-database';
import { pushEnabledHere } from './push';

export interface Sidebar {
  private: PageTreeNodeDto[];
  team: PageTreeNodeDto[];
  /** Phase 10: fremde Seiten mit Freigabe */
  shared?: PageTreeNodeDto[];
}

export const useSidebar = (ws: string) =>
  useQuery({
    queryKey: qk.sidebar(ws),
    queryFn: () => apiGet<Sidebar>(`/workspaces/${ws}/sidebar`),
  });
export const useChildren = (pageId: string, enabled: boolean) =>
  useQuery({
    queryKey: qk.children(pageId),
    queryFn: () => apiGet<PageTreeNodeDto[]>(`/pages/${pageId}/children`),
    enabled,
  });
export const usePage = (pageId: string) =>
  useQuery({ queryKey: qk.page(pageId), queryFn: () => apiGet<PageDto>(`/pages/${pageId}`) });
export const useFavorites = (ws: string) =>
  useQuery({
    queryKey: qk.favorites(ws),
    queryFn: () => apiGet<FavoriteDto[]>(`/workspaces/${ws}/favorites`),
  });
export const useRecent = (ws: string) =>
  useQuery({
    queryKey: qk.recent(ws),
    queryFn: () => apiGet<RecentPageDto[]>(`/workspaces/${ws}/recent`),
  });

/** Nach Strukturänderungen: Baum, Favoriten, Papierkorb neu laden. */
export function invalidateTree(qc: QueryClient, ws: string): void {
  void qc.invalidateQueries({ queryKey: qk.sidebar(ws) });
  void qc.invalidateQueries({ queryKey: ['children'] });
  void qc.invalidateQueries({ queryKey: qk.favorites(ws) });
  void qc.invalidateQueries({ queryKey: qk.recent(ws) });
  void qc.invalidateQueries({ queryKey: qk.trash(ws) });
  void qc.invalidateQueries({ queryKey: qk.archive(ws) });
  void qc.invalidateQueries({ queryKey: qk.boards(ws) });
}

export function usePageActions(ws: string) {
  const qc = useQueryClient();
  const router = useRouter();
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const done = (page?: PageDto) => {
    invalidateTree(qc, ws);
    if (page) qc.setQueryData(qk.page(page.id), page);
  };

  const create = useMutation({
    mutationFn: (input: { parentId?: string | null; scope?: PageScope; title?: string }) =>
      apiPost<PageDto>(`/workspaces/${ws}/pages`, input),
    onSuccess: (page) => {
      done(page);
      router.push(pageHref(ws, page.id));
    },
    onError,
  });
  const update = useMutation({
    mutationFn: ({
      id,
      ...input
    }: {
      id: string;
      title?: string;
      icon?: PageIcon | null;
      cover?: PageCover | null;
      settings?: PageSettings;
    }) => apiPatch<PageDto>(`/pages/${id}`, input),
    onSuccess: (page) => {
      qc.setQueryData(qk.page(page.id), page);
      // Titel und Icon erscheinen auch in Seitenverweisen anderer Seiten
      void qc.invalidateQueries({ queryKey: ['pageSummary', page.id] });
      // Titel und Icon erscheinen in Sidebar und Breadcrumbs
      void qc.invalidateQueries({ queryKey: qk.sidebar(ws) });
      void qc.invalidateQueries({ queryKey: ['children'] });
      void qc.invalidateQueries({ queryKey: qk.favorites(ws) });
    },
    onError,
  });
  const move = useMutation({
    mutationFn: ({ id, ...input }: MovePageInput & { id: string }) =>
      apiPost<PageDto>(`/pages/${id}/move`, input),
    onSuccess: done,
    onError,
  });
  const trash = useMutation({
    mutationFn: (id: string) => apiDelete(`/pages/${id}`),
    onSuccess: () => done(),
    onError,
  });
  const restore = useMutation({
    mutationFn: (id: string) => apiPost<PageDto>(`/pages/${id}/restore`),
    onSuccess: done,
    onError,
  });
  const deletePermanently = useMutation({
    mutationFn: (id: string) => apiDelete(`/pages/${id}/permanent`),
    onSuccess: () => done(),
    onError,
  });
  const archive = useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      apiPost<PageDto>(`/pages/${id}/${archived ? 'archive' : 'unarchive'}`),
    onSuccess: done,
    onError,
  });
  const favorite = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) =>
      on ? apiPost(`/pages/${id}/favorite`) : apiDelete(`/pages/${id}/favorite`),
    onSuccess: (_d, { id }) => {
      void qc.invalidateQueries({ queryKey: qk.favorites(ws) });
      void qc.invalidateQueries({ queryKey: qk.page(id) });
    },
    onError,
  });
  return { create, update, move, trash, restore, deletePermanently, archive, favorite };
}

/** Live-Aktualisierung über Server-Sent Events. */
/** Ereignisse so lange sammeln, bevor neu geladen wird (Massenänderungen: einmal statt je Zeile) */
const REALTIME_BATCH_MS = 200;

/** Systembenachrichtigung, wenn der Nutzer sie erlaubt hat und der Tab im Hintergrund ist. */
function showSystemNotification(text: string, onClick: () => void): void {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (document.visibilityState === 'visible') return;
    // Mit Push zeigt der Service Worker die Meldung schon an
    if (pushEnabledHere()) return;
    const n = new Notification(text, { icon: '/icons/icon-192.png', tag: text });
    n.onclick = () => {
      window.focus();
      onClick();
      n.close();
    };
  } catch {
    // Manche Browser (z. B. iOS) erlauben das nur über einen Service Worker
  }
}

export function useRealtime(ws: string): void {
  const qc = useQueryClient();
  const router = useRouter();
  const tInbox = useTranslations('inbox');
  useEffect(() => {
    const source = new EventSource(`/api/workspaces/${ws}/events`);
    // Gesammelte Invalidierungen; jede betroffene Abfrage lädt je Bündel genau einmal neu
    let pages = new Set<string>();
    let dbEvents = new Map<string, Set<string>>();
    let members = false;
    let workspace = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      const p = pages;
      const d = dbEvents;
      pages = new Set();
      dbEvents = new Map();
      if (p.size) {
        invalidateTree(qc, ws);
        for (const id of p) {
          void qc.invalidateQueries({ queryKey: qk.page(id) });
          void qc.invalidateQueries({ queryKey: ['pageSummary', id] });
        }
        // Zeilen sind Seiten: Titel und Papierkorb wirken auf Datenbankansichten
        void qc.invalidateQueries({ queryKey: ['dbRows'] });
      }
      for (const [id, types] of d) for (const type of types) handleDatabaseEvent(qc, type, id);
      if (members) void qc.invalidateQueries({ queryKey: qk.members(ws) });
      // Workspace-Name kommt serverseitig aus /auth/me
      if (workspace) router.refresh();
      members = false;
      workspace = false;
    };
    source.addEventListener('change', (msg) => {
      let event: RealtimeEvent;
      try {
        event = JSON.parse((msg as MessageEvent<string>).data) as RealtimeEvent;
      } catch {
        return;
      }
      // Phase 10: Kommentare und Posteingang
      if (event.type === 'comments.changed') {
        void qc.invalidateQueries({ queryKey: qk.comments(event.entityId) });
        return;
      }
      if (event.type === 'notification.created') {
        void qc.invalidateQueries({ queryKey: qk.inbox(ws) });
        // 1.3.6: Erinnerungen zusätzlich als Hinweis in der App und, falls erlaubt, vom System
        const p = event.payload as {
          kind?: string;
          pageId?: string;
          title?: string;
          excerpt?: string;
        };
        // Bereich Schule: Entfall, Vertretung oder Raumänderung (mit Details aus dem Hinweis)
        if ((p.kind === 'reminder' || p.kind === 'school') && p.pageId) {
          const page = p.title || tInbox('untitled');
          const text =
            p.kind === 'school'
              ? [tInbox('type.school', { page }), p.excerpt].filter(Boolean).join(' · ')
              : tInbox('type.reminder', { page });
          const open = () => router.push(pageHref(ws, p.pageId!));
          toast(text, { duration: 15_000, action: { label: tInbox('open'), onClick: open } });
          showSystemNotification(text, open);
        }
        return;
      }
      if (event.type === 'family.changed') {
        void qc.invalidateQueries({ queryKey: qk.family(ws) });
        return;
      }
      if (event.type === 'recipes.changed') {
        const { part } = event.payload as { part?: string };
        // Titel und Sichtbarkeit eines Rezepts stehen auch im Plan und auf der Einkaufsliste
        void qc.invalidateQueries({
          queryKey: part === 'recipes' || !part ? qk.recipes(ws) : [...qk.recipes(ws), part],
        });
        void qc.invalidateQueries({ queryKey: [...qk.recipes(ws), 'summary'] });
        return;
      }
      if (event.type.startsWith('page.')) pages.add(event.entityId);
      else if (event.type.startsWith('database.')) {
        const set = dbEvents.get(event.entityId) ?? new Set<string>();
        set.add(event.type);
        dbEvents.set(event.entityId, set);
      } else if (event.type === 'members.changed') members = true;
      else if (event.type === 'workspace.updated') workspace = true;
      else return;
      timer ??= setTimeout(flush, REALTIME_BATCH_MS);
    });
    return () => {
      source.close();
      if (timer) clearTimeout(timer);
    };
  }, [qc, ws, router, tInbox]);
}
