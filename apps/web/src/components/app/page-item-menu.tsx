'use client';

import type { PageTreeNodeDto } from '@jotion/shared';
import {
  Archive,
  Copy,
  CornerDownRight,
  ExternalLink,
  Link2,
  MoreHorizontal,
  PenLine,
  Star,
  StarOff,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useState } from 'react';
import { useFavorites, usePageActions } from '@/lib/hooks';
import { useKbd } from '@/lib/keys';
import { usePageCommands } from '@/lib/page-commands';
import { useIsTouch } from '@/lib/touch';
import { IconButton } from '../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';
import { Sheet, SheetGroup, SheetItem } from '../ui/sheet';

/** "…"-Menü einer Seite in der Sidebar. Auf Touch-Geräten als Blatt von unten. */
export function PageItemMenu({
  ws,
  node,
  open: openProp,
  onOpenChange: onOpenChangeProp,
  onRename,
}: {
  ws: string;
  node: Pick<PageTreeNodeDto, 'id' | 'title'>;
  /** 1.2: von außen steuerbar, z. B. durch langes Drücken auf die Seite */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Umbenennen direkt in der Seitenleiste (fehlt, wo das nicht geht) */
  onRename?: () => void;
}) {
  const t = useTranslations('sidebar');
  const tc = useTranslations('common');
  const tp = useTranslations('page');
  const tx = useTranslations('contentPage');
  const kbd = useKbd();
  // Ohne Steuerung von außen (z. B. bei „Kürzlich verwendet“) hält das Menü den Zustand selbst,
  // sonst ließe sich das Blatt auf Touch-Geräten nicht öffnen
  const [innerOpen, setInnerOpen] = useState(false);
  const open = openProp ?? innerOpen;
  const onOpenChange = (o: boolean) => {
    if (openProp === undefined) setInnerOpen(o);
    onOpenChangeProp?.(o);
  };
  const touch = useIsTouch();
  const favorites = useFavorites(ws);
  const { favorite, archive } = usePageActions(ws);
  const cmd = usePageCommands(ws);
  const isFav = favorites.data?.some((f) => f.id === node.id) ?? false;

  const toggleFavorite = () => favorite.mutate({ id: node.id, on: !isFav });
  const archivePage = () =>
    archive.mutate(
      { id: node.id, archived: true },
      { onSuccess: () => toast.success(t('archived')) },
    );
  const actions = [
    {
      icon: isFav ? StarOff : Star,
      label: isFav ? t('removeFavorite') : t('addFavorite'),
      run: toggleFavorite,
    },
    { icon: Link2, label: t('copyLink'), run: () => void cmd.copyLink(node.id) },
    ...(onRename
      ? [{ icon: PenLine, label: t('rename'), run: onRename, keys: 'F2', id: 'rename' }]
      : []),
    {
      icon: Copy,
      label: tx('duplicate'),
      run: () => void cmd.duplicate(node.id, false),
      keys: 'Mod+D',
      id: 'duplicate',
    },
    { icon: CornerDownRight, label: tp('moveTo'), run: () => void cmd.moveTo(node.id), id: 'move' },
    {
      icon: ExternalLink,
      label: t('openInNewTab'),
      run: () => cmd.openInNewTab(node.id),
      id: 'new-tab',
    },
  ] as { icon: typeof Star; label: string; run: () => void; keys?: string; id?: string }[];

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
            {actions.map((a) => (
              <SheetItem
                key={a.label}
                icon={a.icon}
                onClick={run(a.run)}
                testId={a.id ? `page-item-${a.id}` : undefined}
              >
                {a.label}
              </SheetItem>
            ))}
          </SheetGroup>
          <SheetGroup>
            <SheetItem icon={Archive} onClick={run(archivePage)}>
              {t('archive')}
            </SheetItem>
            <SheetItem icon={Trash2} destructive onClick={run(() => cmd.trashWithUndo(node.id))}>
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
        {actions.map((a) => (
          <MenuItem
            key={a.label}
            icon={a.icon}
            onSelect={a.run}
            shortcut={a.keys ? kbd(a.keys) : undefined}
            data-testid={a.id ? `page-item-${a.id}` : undefined}
          >
            {a.label}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem icon={Archive} onSelect={archivePage}>
          {t('archive')}
        </MenuItem>
        <MenuItem
          icon={Trash2}
          destructive
          onSelect={() => cmd.trashWithUndo(node.id)}
          shortcut={kbd('Mod+Del')}
        >
          {t('moveToTrash')}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
