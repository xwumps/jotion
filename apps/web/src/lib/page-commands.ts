'use client';

import type { DuplicateResultDto } from '@jotion/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { apiPost, errorMessage } from './api-client';
import { pageHref } from './format';
import { invalidateTree, usePageActions } from './hooks';
import { pickPage } from './quick-search-store';

/**
 * Seitenbefehle, die Seitenmenü, Seitenleiste und Tastenkürzel gemeinsam nutzen:
 * Duplizieren, Verschieben nach …, Papierkorb mit „Rückgängig“ und Link kopieren.
 */
export function usePageCommands(ws: string) {
  const t = useTranslations('sidebar');
  const tp = useTranslations('page');
  const tx = useTranslations('contentPage');
  const router = useRouter();
  const qc = useQueryClient();
  const { trash, restore, move } = usePageActions(ws);

  const duplicate = async (id: string, open = true) => {
    const pending = toast.loading(tx('duplicating'));
    try {
      const res = await apiPost<DuplicateResultDto>(`/pages/${id}/duplicate`);
      invalidateTree(qc, ws);
      toast.success(tx('duplicated', { count: res.pages }), { id: pending });
      if (open) router.push(pageHref(ws, res.id));
      return res.id;
    } catch (err) {
      toast.error(errorMessage(err), { id: pending });
      return null;
    }
  };

  const moveTo = async (id: string) => {
    const target = await pickPage('move');
    if (!target || target === id) return;
    move.mutate({ id, parentId: target }, { onSuccess: () => toast.success(tp('moved')) });
  };

  /** In den Papierkorb, mit „Rückgängig“ im Hinweis (wie in Notion). */
  const trashWithUndo = (id: string) =>
    trash.mutate(id, {
      onSuccess: () =>
        toast.success(t('movedToTrash'), {
          action: { label: tp('undo'), onClick: () => restore.mutate(id) },
        }),
    });

  const copyLink = async (id: string) => {
    await navigator.clipboard.writeText(
      new URL(pageHref(ws, id), window.location.origin).toString(),
    );
    toast.success(t('linkCopied'));
  };

  const openInNewTab = (id: string) =>
    window.open(pageHref(ws, id), '_blank', 'noopener,noreferrer');

  return { duplicate, moveTo, trashWithUndo, copyLink, openInNewTab };
}
