'use client';

import {
  hasLibraryTotal,
  LIBRARY_STATUSES,
  libraryProgress,
  type LibraryDto,
  type LibraryItemDto,
  type LibraryStatus,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Check,
  Clock,
  Highlighter,
  Link2,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Search,
  Star,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { errorMessage } from '@/lib/api-client';
import { useKbd } from '@/lib/keys';
import {
  filterLibrary,
  libraryHref,
  libraryTags,
  looksLikeUrl,
  NO_FILTER,
  shelf,
  type LibraryFilter,
  type LibraryFilterKind,
} from '@/lib/library';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/menu';
import { PendingIcon } from '../../ui/pending';
import { Select } from '../../ui/select';
import { ToolPage } from '../tool-page';
import { localDay } from '../use-habits';
import { Cover, KIND_ICONS } from './cover';
import { ItemDialog, primaryButton, type DialogTarget } from './item-dialog';
import { useItemActions, useLibrary, useLibraryHighlights, useSaveItem } from './use-library';

const APP = { ['--app' as string]: 'var(--c-yellow)' };
const KINDS: LibraryFilterKind[] = ['all', 'link', 'book', 'video', 'podcast'];
const MANUAL = ['book', 'movie', 'series', 'podcast'] as const;
/** So viele Einträge zeigt ein Regal, bis man alle aufklappt */
const SHELF = 12;
type Tab = 'shelves' | 'highlights';

/** Filter überlebt den Weg in einen Eintrag und zurück */
let remembered: { tab: Tab; filter: LibraryFilter } = { tab: 'shelves', filter: NO_FILTER };

export function LibraryView({ ws }: { ws: string }) {
  const t = useTranslations('library');
  const query = useLibrary(ws);
  const save = useSaveItem(ws);
  const actions = useItemActions(ws);
  const [dialog, setDialog] = useState<DialogTarget | null>(null);
  const [tab, setTab] = useState(remembered.tab);
  const [filter, setFilter] = useState(remembered.filter);
  useEffect(() => {
    remembered = { tab, filter };
  }, [tab, filter]);

  // Link irgendwo auf der Seite einfügen genügt
  const { mutate } = save;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return;
      const url = e.clipboardData?.getData('text/plain').trim() ?? '';
      if (!/^https?:\/\//i.test(url) || !looksLikeUrl(url)) return;
      e.preventDefault();
      mutate({ kind: 'link', url });
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [mutate]);

  const data = query.data;
  const items = useMemo(() => data?.items ?? [], [data]);
  const tags = useMemo(() => libraryTags(items), [items]);
  const shown = useMemo(() => filterLibrary(items, filter), [items, filter]);
  const patch = (p: Partial<LibraryFilter>) => setFilter((f) => ({ ...f, ...p }));
  const filtered = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);

  return (
    <ToolPage ws={ws} id="library" wide>
      <div className="mx-auto w-full max-w-[1100px] px-4 pb-20 pt-3 sm:px-12" style={APP}>
        <AddBar
          busy={save.isPending}
          onLink={(url, done) => save.mutate({ kind: 'link', url }, { onSuccess: done })}
          onManual={(kind, title) => setDialog({ kind, title })}
        />
        {query.isError && (
          <p className="mt-6 text-[14px] text-fg-muted">{errorMessage(query.error)}</p>
        )}
        {!data && !query.isError && <Skeleton />}
        {data && !items.length && <Empty onBook={() => setDialog({ kind: 'book' })} />}
        {data && items.length > 0 && (
          <>
            <YearStats data={data} onHighlights={() => setTab('highlights')} ws={ws} />
            <div className="mb-5 mt-8 flex flex-wrap items-center gap-x-2 gap-y-2.5">
              <div
                role="tablist"
                className="-ml-2 mr-2 flex text-[15px] font-semibold"
                aria-label={t('shelves')}
              >
                {(['shelves', 'highlights'] as const).map((x) => (
                  <button
                    key={x}
                    type="button"
                    role="tab"
                    aria-selected={tab === x}
                    onClick={() => setTab(x)}
                    className={cn(
                      'h-8 rounded-md px-2 hover:bg-hover touch:h-10',
                      tab !== x && 'font-medium text-fg-subtle',
                    )}
                    data-testid={`library-tab-${x}`}
                  >
                    {t(x)}
                  </button>
                ))}
              </div>
              <div className="order-last -mx-4 flex w-[calc(100%+2rem)] gap-1.5 overflow-x-auto px-4 sm:order-none sm:mx-0 sm:w-auto sm:px-0">
                {KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={filter.kind === k}
                    onClick={() => patch({ kind: k })}
                    className={cn(
                      'h-7 shrink-0 rounded-full border px-3 text-[13px] transition-colors touch:h-9',
                      filter.kind === k
                        ? 'border-transparent bg-[color-mix(in_srgb,var(--app)_20%,transparent)] font-medium'
                        : 'border-border text-fg-muted hover:bg-hover',
                    )}
                    data-testid={`library-filter-${k}`}
                  >
                    {t(`filters.${k}`)}
                  </button>
                ))}
              </div>
              <div className="flex w-full items-center gap-1.5 sm:ml-auto sm:w-auto">
                <label className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-border px-2 focus-within:border-accent sm:w-[190px] touch:h-10">
                  <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                  <input
                    type="search"
                    value={filter.text}
                    onChange={(e) => patch({ text: e.target.value })}
                    placeholder={t('find')}
                    aria-label={t('search')}
                    className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-fg-subtle touch:text-[16px]"
                    data-testid="library-search"
                  />
                </label>
                {tags.length > 0 && (
                  <Select
                    value={filter.tag ?? ''}
                    onChange={(e) => patch({ tag: e.target.value || null })}
                    aria-label={t('tags')}
                    className="h-8 max-w-[150px] rounded-lg border border-border bg-transparent px-2 text-[13px] text-fg-muted touch:h-10"
                    data-testid="library-tag-filter"
                  >
                    <option value="">{t('allTags')}</option>
                    {tags.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </Select>
                )}
                <IconButton
                  className="size-8"
                  aria-label={t('favorites')}
                  title={t('favorites')}
                  aria-pressed={filter.favorite}
                  onClick={() => patch({ favorite: !filter.favorite })}
                  data-testid="library-favorites"
                >
                  <Star className={cn(filter.favorite && 'fill-current text-[var(--app)]')} />
                </IconButton>
              </div>
            </div>
            {tab === 'highlights' ? (
              <Highlights ws={ws} items={shown} text={filter.text} />
            ) : filtered && !shown.length ? (
              <div className="py-14 text-center text-[14px] text-fg-muted">
                <p>{t('noMatch')}</p>
                <button
                  type="button"
                  onClick={() => setFilter(NO_FILTER)}
                  className="mt-2 rounded-md px-2 py-1 font-medium text-accent hover:bg-hover"
                >
                  {t('reset')}
                </button>
              </div>
            ) : (
              LIBRARY_STATUSES.map((status) => (
                <Shelf
                  key={status}
                  ws={ws}
                  status={status}
                  items={shelf(shown, status)}
                  hideEmpty={filtered}
                  actions={actions}
                  onEdit={(item) => setDialog({ item })}
                />
              ))
            )}
          </>
        )}
      </div>
      {dialog && <ItemDialog ws={ws} target={dialog} onClose={() => setDialog(null)} />}
    </ToolPage>
  );
}

/** Ein Feld für alles: Adresse speichert den Link, alles andere wird Titel eines Buchs */
function AddBar({
  busy,
  onLink,
  onManual,
}: {
  busy: boolean;
  onLink: (url: string, done: () => void) => void;
  onManual: (kind: (typeof MANUAL)[number], title?: string) => void;
}) {
  const t = useTranslations('library');
  const [text, setText] = useState('');
  const submit = () => {
    const value = text.trim();
    if (!value || busy) return;
    if (looksLikeUrl(value)) return onLink(value, () => setText(''));
    onManual('book', value);
    setText('');
  };
  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex items-center gap-1.5 rounded-xl border border-border bg-bg-elevated p-1.5 shadow-[var(--input-shadow)] transition-colors focus-within:border-[color-mix(in_srgb,var(--app)_60%,var(--border))]"
    >
      <span className="ml-1.5 shrink-0 text-[var(--app)]">
        <PendingIcon busy={busy} icon={Link2} className="size-4.5" />
      </span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={2048}
        placeholder={t('add')}
        aria-label={t('add')}
        aria-busy={busy}
        autoComplete="off"
        className="h-9 min-w-0 flex-1 bg-transparent px-1 text-[15px] outline-none placeholder:text-fg-subtle touch:text-[16px]"
        data-testid="library-add"
      />
      {text.trim() ? (
        <button
          type="submit"
          disabled={busy}
          className={primaryButton}
          data-testid="library-add-save"
        >
          {t('save')}
        </button>
      ) : (
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[14px] font-medium text-fg-muted hover:bg-hover touch:h-11"
              data-testid="library-manual"
            >
              <Plus className="size-4" />
              <span className="max-sm:sr-only">{t('manual')}</span>
            </button>
          </MenuTrigger>
          <MenuContent align="end">
            {MANUAL.map((k) => (
              <MenuItem
                key={k}
                icon={KIND_ICONS[k]}
                onSelect={() => onManual(k)}
                data-testid={`library-new-${k}`}
              >
                {t(`kinds.${k}`)}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      )}
    </form>
  );
}

function Empty({ onBook }: { onBook: () => void }) {
  const t = useTranslations('library');
  const kbd = useKbd();
  return (
    <div className="flex flex-col items-center py-16 text-center" data-testid="library-empty">
      <div className="mb-8 flex items-end gap-3" aria-hidden>
        {MANUAL.slice(0, 3).map((k, i) => (
          <Cover
            key={k}
            item={{ kind: k, title: t(`kinds.${k}`), author: null, image: null, siteName: null }}
            color={`var(--c-${['blue', 'orange', 'purple'][i]})`}
            className={cn(
              'w-[88px] rounded-md shadow-popover',
              ['-rotate-6', 'mb-3 w-[100px]', 'rotate-6'][i],
            )}
          />
        ))}
      </div>
      <h2 className="text-balance text-[20px] font-semibold">{t('emptyTitle')}</h2>
      <p className="mt-2 max-w-[440px] text-balance text-[15px] text-fg-muted">{t('empty')}</p>
      <button type="button" className={cn(primaryButton, 'mt-5')} onClick={onBook}>
        <Plus />
        {t('addFirst')}
      </button>
      <p className="mt-4 text-[13px] text-fg-subtle touch:hidden">
        {t('addHint', { key: kbd('Mod+V') })}
      </p>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mt-6 animate-pulse" aria-hidden>
      <div className="h-[104px] rounded-2xl bg-hover" />
      <div className="mt-14 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="aspect-square rounded-xl bg-hover" />
        ))}
      </div>
    </div>
  );
}

/** Bücher des Jahres mit Ziel, gelesene Artikel, wartende Lesezeit, Markierungen */
function YearStats({
  ws,
  data,
  onHighlights,
}: {
  ws: string;
  data: LibraryDto;
  onHighlights: () => void;
}) {
  const t = useTranslations('library');
  const [editing, setEditing] = useState(false);
  const year = Number(localDay().slice(0, 4));
  const finished = data.items.filter((i) => i.finishedOn?.startsWith(`${year}-`));
  const books = finished.filter((i) => i.kind === 'book').length;
  const target = data.goals.find((g) => g.year === year)?.target ?? null;
  const share = target ? Math.min(1, books / target) : books ? 1 : 0;
  const minutes = data.items
    .filter((i) => i.status !== 'done' && i.minutes)
    .reduce((n, i) => n + i.minutes! * (1 - i.progress / 100), 0);
  const marks = data.items.reduce((n, i) => n + i.highlightCount, 0);
  const R = 30;
  const round = 2 * Math.PI * R;
  const tile =
    'flex flex-col justify-center rounded-2xl border border-border bg-bg-elevated px-4 py-3 text-left';
  return (
    <div className="mt-5 grid grid-cols-3 gap-2.5 md:grid-cols-[2.2fr_1fr_1fr_1fr]">
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="jt-app-card col-span-3 flex items-center gap-4 p-4 text-left md:col-span-1"
        data-testid="library-goal"
      >
        <svg viewBox="0 0 72 72" className="size-[72px] shrink-0 -rotate-90" aria-hidden>
          <circle cx="36" cy="36" r={R} fill="none" stroke="var(--active)" strokeWidth="7" />
          <circle
            cx="36"
            cy="36"
            r={R}
            fill="none"
            stroke="var(--app)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${share * round} ${round}`}
            opacity={share ? 1 : 0}
            className="transition-[stroke-dasharray] duration-700"
          />
          <text
            x="36"
            y="36"
            transform="rotate(90 36 36)"
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-current text-[21px] font-bold tabular-nums"
          >
            {books}
          </text>
        </svg>
        <span className="min-w-0">
          <span className="block text-[17px] font-semibold leading-snug">
            {t('booksYear', { count: books })}
          </span>
          <span className="mt-1 flex items-center gap-1.5 text-[13px] font-medium text-[var(--app)]">
            <Target className="size-3.5 shrink-0" aria-hidden />
            {target ? t('goalLeft', { left: Math.max(0, target - books), target }) : t('goalSet')}
          </span>
        </span>
      </button>
      <div className={tile}>
        <span className="whitespace-nowrap text-[19px] font-bold tabular-nums sm:text-[22px]">
          {finished.filter((i) => i.kind === 'link').length}
        </span>
        <span className="text-[12px] leading-tight text-fg-muted">{t('articlesYear')}</span>
      </div>
      <div className={tile}>
        <span className="whitespace-nowrap text-[19px] font-bold tabular-nums sm:text-[22px]">
          {minutes < 90
            ? t('minutes', { minutes: Math.round(minutes) })
            : t('hours', { hours: Math.round(minutes / 60) })}
        </span>
        <span className="text-[12px] leading-tight text-fg-muted">{t('waiting')}</span>
      </div>
      <button type="button" className={cn(tile, 'hover:bg-hover')} onClick={onHighlights}>
        <span className="whitespace-nowrap text-[19px] font-bold tabular-nums sm:text-[22px]">
          {marks}
        </span>
        <span className="text-[12px] leading-tight text-fg-muted">{t('highlightsStat')}</span>
      </button>
      {editing && (
        <GoalDialog ws={ws} year={year} target={target} onClose={() => setEditing(false)} />
      )}
    </div>
  );
}

function GoalDialog({
  ws,
  year,
  target,
  onClose,
}: {
  ws: string;
  year: number;
  target: number | null;
  onClose: () => void;
}) {
  const t = useTranslations('library');
  const { goal } = useItemActions(ws);
  const [value, setValue] = useState(String(target ?? 12));
  const set = (n: number | null) => goal.mutate({ year, target: n }, { onSuccess: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t('goalTitle', { year })} className="max-w-[360px]">
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            if (Number(value) >= 1) set(Number(value));
          }}
        >
          <Field
            label={t('goalLabel')}
            type="number"
            inputMode="numeric"
            min={1}
            max={1000}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            data-testid="library-goal-input"
          />
          <div className="mt-5 flex items-center justify-between">
            {target ? (
              <button
                type="button"
                onClick={() => set(null)}
                className="rounded-md px-2 py-1.5 text-[14px] text-fg-muted hover:bg-hover"
              >
                {t('goalRemove')}
              </button>
            ) : (
              <span />
            )}
            <button type="submit" className={primaryButton} data-testid="library-goal-save">
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Shelf({
  ws,
  status,
  items,
  hideEmpty,
  actions,
  onEdit,
}: {
  ws: string;
  status: LibraryStatus;
  items: LibraryItemDto[];
  hideEmpty: boolean;
  actions: ReturnType<typeof useItemActions>;
  onEdit: (item: LibraryItemDto) => void;
}) {
  const t = useTranslations('library');
  const [all, setAll] = useState(false);
  if (!items.length && hideEmpty) return null;
  const big = status === 'active';
  const visible = all ? items : items.slice(0, SHELF);
  return (
    <section className="mb-9" data-testid={`library-shelf-${status}`}>
      <h2 className="mb-3 flex items-baseline gap-2 text-[17px] font-semibold">
        {t(`status.${status}`)}
        <span className="text-[13px] font-normal tabular-nums text-fg-subtle">{items.length}</span>
      </h2>
      {!items.length && (
        <p className="rounded-xl border border-dashed border-border px-4 py-5 text-[14px] text-fg-muted">
          {t(`shelfEmpty.${status}`)}
        </p>
      )}
      <ul
        className={cn(
          'grid',
          big
            ? 'gap-3 sm:grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5',
        )}
      >
        {visible.map((item) => (
          <li
            key={item.id}
            className="group relative min-w-0"
            data-testid="library-item"
            data-title={item.title}
          >
            {big ? <ActiveCard ws={ws} item={item} /> : <ShelfCard ws={ws} item={item} />}
            <CardMenu item={item} actions={actions} onEdit={() => onEdit(item)} />
          </li>
        ))}
      </ul>
      {visible.length < items.length && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-4 rounded-md px-2 py-1 text-[14px] text-fg-muted hover:bg-hover"
        >
          {t('showAll', { count: items.length })}
        </button>
      )}
    </section>
  );
}

/** "Seite 120 von 300", "40 %", "6 Min." */
export function useProgressText() {
  const t = useTranslations('library');
  return (i: LibraryItemDto): string | null => {
    if (i.kind === 'link')
      return i.progress && i.status !== 'done'
        ? t('percent', { percent: i.progress })
        : i.minutes
          ? t('minutes', { minutes: i.minutes })
          : null;
    if (!hasLibraryTotal(i.kind) || (!i.progress && !i.total)) return null;
    const unit = i.kind === 'book' ? 'pages' : 'episodes';
    if (!i.progress) return t(`${unit}Total`, { count: i.total! });
    return i.total
      ? t(unit, { done: i.progress, total: i.total })
      : t(`${unit}Done`, { done: i.progress });
  };
}

const focusRing = 'outline-none focus-visible:ring-2 focus-visible:ring-accent';

/** Angefangenes: breit, mit Fortschritt */
function ActiveCard({ ws, item }: { ws: string; item: LibraryItemDto }) {
  const progress = libraryProgress(item);
  const text = useProgressText()(item);
  return (
    <Link
      href={libraryHref(ws, item.id)}
      className={cn('jt-app-card flex h-[124px] items-center gap-3.5 p-3.5', focusRing)}
      data-testid="library-open"
    >
      <Cover
        item={item}
        small
        className={cn(
          'shrink-0 rounded-md shadow-[0_4px_14px_-4px_rgba(0,0,0,0.35)]',
          item.kind === 'link' ? 'w-[104px]' : item.kind === 'podcast' ? 'w-[92px]' : 'h-full',
        )}
      />
      <span className="flex h-full min-w-0 flex-1 flex-col pr-5">
        <span className="line-clamp-2 text-[15px] font-semibold leading-snug">{item.title}</span>
        <span className="mt-0.5 truncate text-[13px] text-fg-muted">
          {item.author ?? item.siteName}
        </span>
        {(progress !== null || text) && (
          <span className="mt-auto">
            <span className="text-[12px] font-medium tabular-nums text-fg-muted">{text}</span>
            {progress !== null && (
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-active">
                <span
                  className="block h-full rounded-full bg-[var(--app)] transition-[width] duration-500"
                  style={{ width: `${progress * 100}%` }}
                />
              </span>
            )}
          </span>
        )}
      </span>
    </Link>
  );
}

function ShelfCard({ ws, item }: { ws: string; item: LibraryItemDto }) {
  const t = useTranslations('library');
  const text = useProgressText()(item);
  const Icon = KIND_ICONS[item.kind];
  return (
    <Link
      href={libraryHref(ws, item.id)}
      className={cn('block rounded-xl', focusRing)}
      data-testid="library-open"
    >
      <span className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border bg-bg-sidebar transition-[border-color,box-shadow] duration-200 group-hover:border-[color-mix(in_srgb,var(--app)_45%,var(--border))] group-hover:shadow-[0_12px_26px_-16px_color-mix(in_srgb,var(--app)_70%,transparent)]">
        <Cover
          item={item}
          className={cn(
            'transition-transform duration-300 motion-safe:group-hover:scale-[1.03]',
            item.kind === 'link'
              ? 'size-full !aspect-auto'
              : 'h-[84%] rounded-[5px] shadow-[0_10px_22px_-8px_rgba(0,0,0,0.45)]',
          )}
        />
      </span>
      <span className="mt-2 line-clamp-2 text-[14px] font-medium leading-snug [overflow-wrap:anywhere]">
        {item.title}
      </span>
      <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-fg-muted">
        <Icon className="size-3 shrink-0" aria-hidden />
        <span className="truncate">
          {[item.author ?? item.siteName, item.status === 'later' ? text : null]
            .filter(Boolean)
            .join(' · ') || t(`kinds.${item.kind}`)}
        </span>
        {item.favorite && (
          <Star className="size-3 shrink-0 fill-current text-[var(--app)]" aria-hidden />
        )}
      </span>
      {item.rating && (
        <span
          role="img"
          className="mt-1 block text-[12px] leading-none tracking-[0.1em] text-[var(--app)]"
          aria-label={t('stars', { count: item.rating })}
        >
          {'★'.repeat(item.rating)}
          <span className="text-fg-subtle/40">{'★'.repeat(5 - item.rating)}</span>
        </span>
      )}
    </Link>
  );
}

const STATUS_ICONS = { active: Play, later: Clock, done: Check };

function CardMenu({
  item,
  actions,
  onEdit,
}: {
  item: LibraryItemDto;
  actions: ReturnType<typeof useItemActions>;
  onEdit: () => void;
}) {
  const t = useTranslations('library');
  const { update, remove } = actions;
  return (
    <Menu>
      <MenuTrigger asChild>
        <IconButton
          className="absolute right-2 top-2 size-7 bg-bg-elevated opacity-0 shadow-sm transition-opacity focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 touch:opacity-100"
          aria-label={t('menu', { title: item.title })}
          data-testid="library-menu"
        >
          <MoreHorizontal />
        </IconButton>
      </MenuTrigger>
      <MenuContent align="end">
        {LIBRARY_STATUSES.filter((s) => s !== item.status).map((s) => (
          <MenuItem
            key={s}
            icon={STATUS_ICONS[s]}
            onSelect={() => update.mutate({ id: item.id, status: s })}
            data-testid={`library-move-${s}`}
          >
            {t(`status.${s}`)}
          </MenuItem>
        ))}
        <MenuItem
          icon={Star}
          onSelect={() => update.mutate({ id: item.id, favorite: !item.favorite })}
        >
          {t(item.favorite ? 'unfavorite' : 'favorite')}
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={Pencil} onSelect={onEdit}>
          {t('edit')}
        </MenuItem>
        <MenuItem
          icon={Trash2}
          destructive
          onSelect={() =>
            window.confirm(t('removeConfirm', { title: item.title })) && remove.mutate(item.id)
          }
          data-testid="library-remove"
        >
          {t('remove')}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

/** Alle Markierungen, je Eintrag gesammelt */
function Highlights({ ws, items, text }: { ws: string; items: LibraryItemDto[]; text: string }) {
  const t = useTranslations('library');
  const query = useLibraryHighlights(ws, true);
  const { unmark } = useItemActions(ws);
  const list = query.data ?? [];
  const groups = items
    .map((item) => ({ item, marks: list.filter((h) => h.itemId === item.id) }))
    .filter((g) => g.marks.length);
  if (query.isError)
    return <p className="text-[14px] text-fg-muted">{errorMessage(query.error)}</p>;
  if (query.isSuccess && !groups.length)
    return (
      <div className="flex flex-col items-center py-14 text-center text-fg-muted">
        <Highlighter className="mb-3 size-7 text-[var(--app)]" aria-hidden />
        <p className="max-w-[380px] text-balance text-[14px]">
          {t(list.length || text ? 'noMatch' : 'highlightsEmpty')}
        </p>
      </div>
    );
  return (
    <div className="flex max-w-[720px] flex-col gap-8" data-testid="library-highlights">
      {groups.map(({ item, marks }) => (
        <section key={item.id}>
          <Link
            href={libraryHref(ws, item.id)}
            className="-ml-1.5 flex w-fit max-w-full items-center gap-3 rounded-lg p-1.5 hover:bg-hover"
          >
            <Cover item={item} small className="h-10 shrink-0 rounded" />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{item.title}</span>
              <span className="block truncate text-[12px] text-fg-muted">
                {item.author ?? item.siteName}
              </span>
            </span>
          </Link>
          <ul className="mt-2 flex flex-col gap-2">
            {marks.map((h) => (
              <Quote
                key={h.id}
                text={h.text}
                onRemove={() => unmark.mutate({ id: item.id, highlightId: h.id })}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Eine Markierung mit gelbem Strich; ein Klick springt zur Stelle, wenn es sie gibt */
export function Quote({
  text,
  onOpen,
  onRemove,
}: {
  text: string;
  onOpen?: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations('library');
  return (
    <li
      className="group/quote relative rounded-r-lg border-l-[3px] border-[var(--app)] bg-[color-mix(in_srgb,var(--app)_7%,transparent)] py-2 pl-3 pr-9 text-[14px] leading-relaxed"
      data-testid="library-quote"
    >
      {onOpen ? (
        <button type="button" onClick={onOpen} className="whitespace-pre-line text-left">
          {text}
        </button>
      ) : (
        <span className="whitespace-pre-line">{text}</span>
      )}
      <IconButton
        className="absolute right-1.5 top-1.5 opacity-0 focus-visible:opacity-100 group-hover/quote:opacity-100 touch:opacity-100"
        aria-label={t('removeHighlight')}
        title={t('removeHighlight')}
        onClick={onRemove}
      >
        <X />
      </IconButton>
    </li>
  );
}
