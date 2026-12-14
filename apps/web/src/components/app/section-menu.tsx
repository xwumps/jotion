'use client';

import type { PageIcon as PageIconValue } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Eye,
  MoreHorizontal,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { pageHref } from '@/lib/format';
import {
  applySection,
  moveSection,
  SECTION_LIMITS,
  setSectionPref,
  useSectionOrder,
  useSectionPref,
  type SectionId,
  type SectionSort,
} from '@/lib/section-prefs';
import { PageIcon } from '../page/page-icon';
import { IconButton } from '../ui/icon-button';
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
import { autoFocusSearch } from '@/lib/touch';

const SORTS: SectionSort[] = ['manual', 'alpha', 'edited'];
const check = (on: boolean) => (on ? <span className="ml-auto text-fg-subtle">✓</span> : null);

/** "⋯" an einem Abschnitt der Seitenleiste: Sortieren, Anzeigen, Abschnitt verschieben. */
export function SectionMenu({
  id,
  title,
  sortable = true,
  className,
}: {
  id: SectionId;
  title: string;
  sortable?: boolean;
  className?: string;
}) {
  const t = useTranslations('sidebar.section');
  const pref = useSectionPref(id);
  const order = useSectionOrder();
  const at = order.indexOf(id);
  return (
    <Menu>
      <MenuTrigger asChild>
        <IconButton
          className={cn(
            'size-5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 touch:opacity-100',
            className,
          )}
          aria-label={t('options', { section: title })}
          data-testid={`section-menu-${id}`}
        >
          <MoreHorizontal />
        </IconButton>
      </MenuTrigger>
      <MenuContent align="start" className="w-[220px]">
        {sortable && (
          <MenuSub>
            <MenuSubTrigger icon={ArrowUpDown} data-testid="section-sort">
              {t('sort')}
            </MenuSubTrigger>
            <MenuSubContent className="w-[200px]">
              {SORTS.map((s) => (
                <MenuItem
                  key={s}
                  onSelect={() => setSectionPref(id, { sort: s })}
                  data-testid={`section-sort-${s}`}
                >
                  <span className="flex items-center">
                    {t(`sorts.${s}`)}
                    {check(pref.sort === s)}
                  </span>
                </MenuItem>
              ))}
            </MenuSubContent>
          </MenuSub>
        )}
        <MenuSub>
          <MenuSubTrigger icon={Eye} data-testid="section-limit">
            {t('show')}
          </MenuSubTrigger>
          <MenuSubContent className="w-[180px]">
            {SECTION_LIMITS.map((n) => (
              <MenuItem
                key={n}
                onSelect={() => setSectionPref(id, { limit: n })}
                data-testid={`section-limit-${n}`}
              >
                <span className="flex items-center">
                  {n === 0 ? t('all') : t('items', { count: n })}
                  {check(pref.limit === n)}
                </span>
              </MenuItem>
            ))}
          </MenuSubContent>
        </MenuSub>
        <MenuSeparator />
        <MenuItem
          icon={ArrowUp}
          disabled={at <= 0}
          onSelect={() => moveSection(id, -1)}
          data-testid="section-up"
        >
          {t('moveUp')}
        </MenuItem>
        <MenuItem
          icon={ArrowDown}
          disabled={at < 0 || at >= order.length - 1}
          onSelect={() => moveSection(id, 1)}
          data-testid="section-down"
        >
          {t('moveDown')}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

interface PanelItem {
  id: string;
  title: string;
  icon: PageIconValue | null;
  lastEditedAt?: string;
}

/** "⋯ Mehr" unter einem gekürzten Abschnitt; öffnet die volle Liste neben der Seitenleiste. */
export function SectionMore<T extends PanelItem>({
  id,
  ws,
  title,
  items,
  hidden,
  sortable = true,
  onAdd,
}: {
  id: SectionId;
  ws: string;
  title: string;
  items: T[];
  hidden: number;
  sortable?: boolean;
  onAdd?: () => void;
}) {
  const t = useTranslations('sidebar.section');
  const [open, setOpen] = useState(false);
  if (hidden <= 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="jt-side-item w-full text-fg-subtle hover:bg-hover"
        data-testid={`section-more-${id}`}
      >
        <MoreHorizontal className="size-[18px] shrink-0" />
        <span className="truncate">{t('more')}</span>
      </button>
      {open && (
        <SectionPanel
          id={id}
          ws={ws}
          title={title}
          items={items}
          sortable={sortable}
          onAdd={onAdd}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function SectionPanel<T extends PanelItem>({
  id,
  ws,
  title,
  items,
  sortable,
  onAdd,
  onClose,
}: {
  id: SectionId;
  ws: string;
  title: string;
  items: T[];
  sortable: boolean;
  onAdd?: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('sidebar.section');
  const tc = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const pref = useSectionPref(id);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(pathname);

  // Schließen mit Escape, Klick daneben oder beim Seitenwechsel
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (ref.current?.contains(el) || el.closest('[role="menu"]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [onClose]);
  useEffect(() => {
    if (pathname !== first.current) onClose();
  }, [pathname, onClose]);

  const { all } = applySection(items, { ...pref, limit: 0 }, locale);
  const needle = q.trim().toLowerCase();
  const list = needle
    ? all.filter((i) => (i.title || tc('untitled')).toLowerCase().includes(needle))
    : all;

  // Portal: die Seitenleiste hat eine Transformation, darin läge das Panel unter dem Inhalt
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      className="fixed inset-y-0 left-0 z-50 flex w-[min(92vw,320px)] flex-col border-r border-border bg-bg shadow-xl md:left-[264px]"
      data-testid="section-panel"
    >
      <div className="group flex items-center gap-1 px-3 pb-1 pt-3">
        <h2 className="flex-1 truncate text-[14px] font-semibold">{title}</h2>
        <SectionMenu id={id} title={title} sortable={sortable} className="opacity-100" />
        {onAdd && (
          <IconButton className="size-6" onClick={onAdd} aria-label={t('newPage')}>
            <Plus />
          </IconButton>
        )}
        <IconButton className="size-6" onClick={onClose} aria-label={t('close')}>
          <X />
        </IconButton>
      </div>
      <div className="px-3 py-1.5">
        <label className="flex h-8 items-center gap-2 rounded-md bg-hover px-2">
          <Search className="size-4 shrink-0 text-fg-subtle" />
          <input
            autoFocus={autoFocusSearch()}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('search')}
            className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-fg-subtle"
            data-testid="section-panel-search"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {list.map((i) => {
          const href = pageHref(ws, i.id);
          return (
            <Link
              key={i.id}
              href={href}
              className={cn(
                'jt-side-item',
                pathname === href ? 'bg-active font-medium text-fg' : 'hover:bg-hover',
              )}
              data-testid="section-panel-item"
            >
              <PageIcon icon={i.icon} />
              <span className="truncate">{i.title || tc('untitled')}</span>
            </Link>
          );
        })}
        {!list.length && <div className="px-2 py-3 text-[14px] text-fg-subtle">{t('noMatch')}</div>}
      </div>
    </div>,
    document.body,
  );
}
