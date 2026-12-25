'use client';

import type { PageDto } from '@jotion/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useTheme } from 'next-themes';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { pageHref } from './format';
import { usePageActions } from './hooks';
import { isMod, isTyping } from './keys';
import { usePageCommands } from './page-commands';
import { openQuickCapture } from './quick-capture-store';
import { qk } from './query-keys';
import { toggleSidebar } from './sidebar-store';

/**
 * Tastenkürzel der ganzen App an einer Stelle (wie in Notion). Hängt in der Seitenleiste,
 * die auf allen Seiten eines Workspace da ist.
 */
export function useGlobalShortcuts(ws: string) {
  const router = useRouter();
  const params = useParams<{ pageId?: string }>();
  const qc = useQueryClient();
  const { resolvedTheme, setTheme } = useTheme();
  const { create } = usePageActions(ws);
  const cmd = usePageCommands(ws);

  // Immer die aktuellen Werte, ohne den Listener bei jeder Änderung neu zu setzen
  const latest = useRef({ pageId: params.pageId, resolvedTheme, create, cmd });
  latest.current = { pageId: params.pageId, resolvedTheme, create, cmd };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isMod(e) || e.defaultPrevented) return;
      const { pageId, resolvedTheme, create, cmd } = latest.current;
      const key = e.key.toLowerCase();
      const typing = isTyping(e.target);
      const page = pageId ? qc.getQueryData<PageDto>(qk.page(pageId)) : undefined;
      const run = (fn: () => void) => {
        e.preventDefault();
        fn();
      };

      // Überall, auch beim Schreiben
      if (!e.shiftKey && !e.altKey && e.key === '\\') return run(toggleSidebar);
      if (e.altKey && !e.shiftKey && e.code === 'KeyN')
        return run(() => !create.isPending && create.mutate({ scope: 'PRIVATE' }));
      if (e.shiftKey && !e.altKey && e.code === 'Space') return run(() => openQuickCapture());
      if (e.altKey && !e.shiftKey && e.code === 'KeyP' && pageId)
        return run(() => router.push(`/present/${pageId}`));
      if (e.shiftKey && !e.altKey && key === 'l')
        return run(() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'));
      if (!e.shiftKey && !e.altKey && e.key === '[') return run(() => router.back());
      if (!e.shiftKey && !e.altKey && e.key === ']') return run(() => window.history.forward());
      if (!e.shiftKey && !e.altKey && key === 'p' && pageId)
        return run(() => router.push(`/print/${pageId}`));

      // Seitenbefehle (nicht in einem Feld mit markiertem Text)
      if (!pageId || (typing && window.getSelection()?.toString())) return;
      if (!e.shiftKey && !e.altKey && key === 'l') return run(() => void cmd.copyLink(pageId));
      if (e.shiftKey && !e.altKey && key === 'u') {
        const parent = page?.breadcrumbs.at(-1);
        if (parent) run(() => router.push(pageHref(ws, parent.id)));
        return;
      }
      if (e.shiftKey && !e.altKey && key === 'd') return run(() => void cmd.duplicate(pageId));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [qc, router, setTheme, ws]);
}
