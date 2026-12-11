'use client';

import type { PageTreeNodeDto } from '@jotion/shared';
import { Archive, Link2, MoreHorizontal, Star, StarOff, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { pageHref } from '@/lib/format';
import { useFavorites, usePageActions } from '@/lib/hooks';
import { useIsTouch } from '@/lib/touch';
import { IconButton } from '../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';
import { Sheet, SheetGroup, SheetItem } from '../ui/sheet';

/** "…"-Menü einer Seite in der Sidebar. Auf Touch-Geräten als Blatt von unten. */
export function PageItemMenu({
  ws,
  node,
  open,
  onOpenChange,
}: {
  ws: string;
  node: Pick<PageTreeNodeDto, 'id' | 'title'>;
  /** 1.2: von außen steuerbar, z. B. durch langes Drücken auf die Seite */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations('sidebar');
  const tc = useTranslations('common');
  const touch = useIsTouch();
  const favorites = useFavorites(ws);
  const { favorite, archive, trash } = usePageActions(ws);
  const isFav = favorites.data?.some((f) => f.id === node.id) ?? false;

  const copyLink = async () => {
    await navigator.clipboard.writeText(
      new URL(pageHref(ws, node.id), window.location.origin).toString(),
    );
    toast.success(t('linkCopied'));
  };
  const toggleFavorite = () => favorite.mutate({ id: node.id, on: !isFav });
  const archivePage = () =>
    archive.mutate(
      { id: node.id, archived: true },
      { onSuccess: () => toast.success(t('archived')) },
    );
  const trashPage = () =>
    trash.mutate(node.id, { onSuccess: () => toast.success(t('movedToTrash')) });

  if (touch) {
    const close = () => onOpenChange?.(false);
    const run = (fn: () => void) => () => {
      close();
      fn();
    };
    return (
      <>
        <IconButton aria-label={t('more')} onClick={() => onOpenChange?.(true)}>
          <MoreHorizontal />
        </IconButton>
        <Sheet open={!!open} onClose={close} label={t('more')} testId="page-item-sheet">
          <p className="truncate px-1 pb-2 text-[13px] font-medium text-fg-muted">
            {node.title || tc('untitled')}
          </p>
          <SheetGroup>
            <SheetItem icon={isFav ? StarOff : Star} onClick={run(toggleFavorite)}>
              {isFav ? t('removeFavorite') : t('addFavorite')}
            </SheetItem>
            <SheetItem icon={Link2} onClick={run(() => void copyLink())}>
              {t('copyLink')}
            </SheetItem>
          </SheetGroup>
          <SheetGroup>
            <SheetItem icon={Archive} onClick={run(archivePage)}>
              {t('archive')}
            </SheetItem>
            <SheetItem icon={Trash2} destructive onClick={run(trashPage)}>
              {t('moveToTrash')}
            </SheetItem>
          </SheetGroup>
        </Sheet>
      </>
    );
  }

  return (
    <Menu open={open} onOpenChange={onOpenChange}>
      <MenuTrigger asChild>
        <IconButton aria-label={t('more')}>
          <MoreHorizontal />
        </IconButton>
      </MenuTrigger>
      <MenuContent>
        <MenuItem icon={isFav ? StarOff : Star} onSelect={toggleFavorite}>
          {isFav ? t('removeFavorite') : t('addFavorite')}
        </MenuItem>
        <MenuItem icon={Link2} onSelect={() => void copyLink()}>
          {t('copyLink')}
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={Archive} onSelect={archivePage}>
          {t('archive')}
        </MenuItem>
        <MenuItem icon={Trash2} destructive onSelect={trashPage}>
          {t('moveToTrash')}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
