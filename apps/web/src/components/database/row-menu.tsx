'use client';

import { isReadonlyType, type PropertyDto, type RowDto } from '@jotion/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Copy,
  ExternalLink,
  Link2,
  Maximize2,
  MessageSquare,
  PanelRight,
  PenLine,
  Search,
  Smile,
  Star,
  StarOff,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { pageHref, relativeTime } from '@/lib/format';
import { useFavorites, usePageActions } from '@/lib/hooks';
import { useKbd } from '@/lib/keys';
import { usePageCommands } from '@/lib/page-commands';
import { OPEN_COMMENTS_EVENT } from '../comments/comments-panel';
import { IconPicker } from '../page/icon-picker';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from '../ui/menu';
import type { CellContext } from './cells';
import { PROPERTY_ICONS } from './property-meta';
import { autoFocusSearch } from '@/lib/touch';

interface Action {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  keys?: string;
  destructive?: boolean;
  /** Gehört zu einem Untermenü (beim Suchen flach angezeigt) */
  group?: 'edit' | 'open';
}

/**
 * 1.3.6: Menü am Griff (6 Punkte) einer Tabellenzeile, wie in Notion. Öffnet per Klick;
 * Ziehen am Griff verschiebt die Zeile weiterhin.
 */
export function RowMenu({
  row,
  properties,
  ctx,
  onOpenRow,
  children,
}: {
  row: RowDto;
  /** Sichtbare Spalten in Tabellenreihenfolge (für „Eigenschaft bearbeiten“) */
  properties: PropertyDto[];
  ctx: CellContext;
  onOpenRow: (rowId: string) => void;
  /** Der Griff selbst; ein Klick darauf öffnet das Menü */
  children: (open: () => void) => ReactNode;
}) {
  const t = useTranslations('database');
  const ts = useTranslations('sidebar');
  const tp = useTranslations('page');
  const tx = useTranslations('contentPage');
  const locale = useLocale();
  const kbd = useKbd();
  const router = useRouter();
  const qc = useQueryClient();
  const ws = ctx.workspaceId;
  const favorites = useFavorites(ws);
  const pageActions = usePageActions(ws);
  const cmd = usePageCommands(ws);
  const [open, setOpen] = useState(false);
  const [iconOpen, setIconOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const isFav = favorites.data?.some((f) => f.id === row.id) ?? false;

  useEffect(() => {
    if (!open) return;
    setQuery('');
    if (!autoFocusSearch()) return;
    const id = setTimeout(() => searchRef.current?.focus(), 0);
    return () => clearTimeout(id);
  }, [open]);

  /** Zelle der Zeile anklicken, sobald das Menü zu ist (öffnet den passenden Editor) */
  const editCell = (prop: PropertyDto) =>
    setTimeout(() => {
      const cell = document.querySelector<HTMLElement>(
        `[data-row-id="${row.id}"] [data-testid="cell"][data-property="${CSS.escape(prop.name)}"]`,
      );
      cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      cell?.click();
    }, 50);

  const comment = () => {
    router.push(pageHref(ws, row.id));
    // Leiste nach dem Seitenwechsel öffnen (wie aus dem Posteingang)
    for (const ms of [300, 800])
      setTimeout(
        () => window.dispatchEvent(new CustomEvent(OPEN_COMMENTS_EVENT, { detail: row.id })),
        ms,
      );
  };

  const editable = ctx.editable;
  const actions: Action[] = [
    {
      id: 'favorite',
      label: isFav ? ts('removeFavorite') : ts('addFavorite'),
      icon: isFav ? StarOff : Star,
      run: () => pageActions.favorite.mutate({ id: row.id, on: !isFav }),
    },
    ...(editable
      ? [
          {
            id: 'icon',
            label: t('rowMenu.editIcon'),
            icon: Smile,
            run: () => setTimeout(() => setIconOpen(true), 0),
          },
        ]
      : []),
    ...(editable
      ? properties
          .filter((p) => !isReadonlyType(p.type))
          .map((p): Action => ({
            id: `edit-${p.id}`,
            label: p.name,
            icon: PROPERTY_ICONS[p.type],
            run: () => editCell(p),
            group: 'edit',
          }))
      : []),
    {
      id: 'open-peek',
      label: t('rowMenu.openPeek'),
      icon: PanelRight,
      run: () => onOpenRow(row.id),
      group: 'open',
    },
    {
      id: 'open-full',
      label: t('rowMenu.openFull'),
      icon: Maximize2,
      run: () => router.push(pageHref(ws, row.id)),
      group: 'open',
    },
    {
      id: 'open-tab',
      label: ts('openInNewTab'),
      icon: ExternalLink,
      run: () => cmd.openInNewTab(row.id),
      group: 'open',
    },
    {
      id: 'comment',
      label: t('rowMenu.comment'),
      icon: MessageSquare,
      run: comment,
      keys: 'Mod+Shift+M',
    },
    { id: 'copy-link', label: ts('copyLink'), icon: Link2, run: () => void cmd.copyLink(row.id) },
    ...(editable
      ? [
          {
            id: 'duplicate',
            label: tx('duplicate'),
            icon: Copy,
            keys: 'Mod+D',
            run: () => ctx.actions.duplicateRow.mutate(row.id),
          },
          {
            id: 'trash',
            label: ts('moveToTrash'),
            icon: Trash2,
            keys: 'Del',
            destructive: true,
            run: () => ctx.actions.trashRows.mutate([row.id]),
          },
        ]
      : []),
  ];

  const q = query.trim().toLowerCase();
  const matches = q ? actions.filter((a) => a.label.toLowerCase().includes(q)) : [];
  const item = (a: Action) => (
    <MenuItem
      key={a.id}
      icon={a.icon}
      destructive={a.destructive}
      shortcut={a.keys ? kbd(a.keys) : undefined}
      onSelect={a.run}
      data-testid={`row-menu-${a.id}`}
    >
      {a.label}
    </MenuItem>
  );
  const top = actions.filter((a) => !a.group);
  const editItems = actions.filter((a) => a.group === 'edit');
  const openItems = actions.filter((a) => a.group === 'open');
  const editor = ctx.members.find((m) => m.userId === row.lastEditedById)?.name;

  return (
    <span className="relative flex items-center">
      {children(() => setOpen(true))}
      <Menu open={open} onOpenChange={setOpen} modal={false}>
        {/* Nur Anker für die Position: Klicks gehen an den Griff (Ziehen bleibt möglich) */}
        <MenuTrigger asChild>
          <span aria-hidden className="pointer-events-none absolute inset-0" tabIndex={-1} />
        </MenuTrigger>
        <MenuContent
          side="left"
          align="start"
          className="w-[265px]"
          data-testid="row-menu"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <div className="mb-1 flex items-center gap-2 rounded-md border border-border px-2 py-1">
            <Search className="size-3.5 shrink-0 text-fg-subtle" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // Tippen nicht an die Tastatursuche des Menüs weitergeben
                if (!['ArrowDown', 'ArrowUp', 'Escape', 'Tab'].includes(e.key)) e.stopPropagation();
                // Kürzel aus dem Menü (wie in Notion) auch hier
                const mod = e.ctrlKey || e.metaKey;
                const shortcut =
                  mod && !e.shiftKey && e.key.toLowerCase() === 'd'
                    ? 'duplicate'
                    : mod && e.shiftKey && e.key.toLowerCase() === 'm'
                      ? 'comment'
                      : e.key === 'Delete' && !query
                        ? 'trash'
                        : null;
                const hit = shortcut && actions.find((a) => a.id === shortcut);
                if (hit) {
                  e.preventDefault();
                  setOpen(false);
                  hit.run();
                  return;
                }
                if (e.key === 'Enter' && matches[0]) {
                  e.preventDefault();
                  setOpen(false);
                  matches[0].run();
                }
              }}
              placeholder={t('rowMenu.search')}
              aria-label={t('rowMenu.search')}
              className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-fg-subtle"
              data-testid="row-menu-search"
            />
          </div>
          {q ? (
            matches.length > 0 ? (
              matches.map(item)
            ) : (
              <p className="px-2 py-1.5 text-[13px] text-fg-subtle">{t('rowMenu.noResults')}</p>
            )
          ) : (
            <>
              <p className="px-2 pb-0.5 pt-1 text-[12px] font-medium text-fg-subtle">
                {t('rowMenu.page')}
              </p>
              {top.slice(0, editable ? 2 : 1).map(item)}
              {editItems.length > 0 && (
                <MenuSub>
                  <MenuSubTrigger icon={PenLine} data-testid="row-menu-edit-property">
                    {t('rowMenu.editProperty')}
                  </MenuSubTrigger>
                  <MenuSubContent className="max-h-[320px]">{editItems.map(item)}</MenuSubContent>
                </MenuSub>
              )}
              <MenuSub>
                <MenuSubTrigger icon={ArrowUpRight} data-testid="row-menu-open-in">
                  {t('rowMenu.openIn')}
                </MenuSubTrigger>
                <MenuSubContent>{openItems.map(item)}</MenuSubContent>
              </MenuSub>
              <MenuSeparator />
              {top.slice(editable ? 2 : 1, -1).map(item)}
              {editable ? (
                <>
                  <MenuSeparator />
                  {item(top[top.length - 1]!)}
                </>
              ) : (
                item(top[top.length - 1]!)
              )}
            </>
          )}
          <MenuSeparator />
          <div className="px-2 py-1 text-[12px] leading-relaxed text-fg-subtle">
            {tp('editedBy', {
              name: editor ?? '?',
              time: relativeTime(row.lastEditedAt, locale),
            })}
          </div>
        </MenuContent>
      </Menu>
      {editable && (
        <IconPicker
          workspaceId={ws}
          hasIcon={Boolean(row.icon)}
          open={iconOpen}
          onOpenChange={setIconOpen}
          onSelect={(icon) =>
            pageActions.update.mutate(
              { id: row.id, icon },
              { onSuccess: () => void qc.invalidateQueries({ queryKey: ['dbRows'] }) },
            )
          }
        >
          <span aria-hidden className="pointer-events-none absolute inset-0" />
        </IconPicker>
      )}
    </span>
  );
}
