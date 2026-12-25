'use client';

import {
  hasLibraryTotal,
  LIBRARY_STATUSES,
  libraryProgress,
  type LibraryItemDetailDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  ExternalLink,
  FilePlus2,
  FileText,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiClientError, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { libraryTags } from '@/lib/library';
import { toolHref } from '@/lib/tools';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/menu';
import { PendingIcon } from '../../ui/pending';
import { ToolPage } from '../tool-page';
import { ArticleView } from './article-view';
import { Cover, KIND_ICONS } from './cover';
import { ItemDialog, Segments } from './item-dialog';
import { Quote } from './library-view';
import { useItemActions, useLibrary, useLibraryItem } from './use-library';

type Actions = ReturnType<typeof useItemActions>;
const ghost =
  'flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[13px] font-medium hover:bg-hover disabled:opacity-60 touch:h-10 [&_svg]:size-3.5';

/** Ein Eintrag: Kopf mit Status, Artikel zum Lesen, daneben Fortschritt, Notiz, Markierungen */
export function ItemView({ ws, id }: { ws: string; id: string }) {
  const t = useTranslations('library');
  const query = useLibraryItem(ws, id);
  const actions = useItemActions(ws);
  const item = query.data;
  const gone = query.error instanceof ApiClientError && query.error.status === 404;
  return (
    <ToolPage ws={ws} id="library" wide sub={item?.title ?? ''}>
      <div
        className="mx-auto w-full max-w-[1040px] px-4 pb-24 pt-4 sm:px-12"
        style={{ ['--app' as string]: 'var(--c-yellow)' }}
      >
        {query.isError && (
          <div className="py-20 text-center text-[15px] text-fg-muted" data-testid="library-gone">
            <p>{gone ? t('goneTitle') : errorMessage(query.error)}</p>
            <Link href={toolHref(ws, 'library')} className="mt-2 inline-block text-accent">
              {t('back')}
            </Link>
          </div>
        )}
        {item && <Item key={item.id} ws={ws} item={item} actions={actions} />}
      </div>
    </ToolPage>
  );
}

function Item({ ws, item, actions }: { ws: string; item: LibraryItemDetailDto; actions: Actions }) {
  const t = useTranslations('library');
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const { update, remove, refetch, makePage } = actions;
  const Icon = KIND_ICONS[item.kind];
  const reading = item.article && item.kind === 'link';
  const jump = (highlightId: string) =>
    document
      .querySelector(`[data-mark="${highlightId}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });

  return (
    <>
      <header className="flex gap-4 sm:gap-6">
        <Cover
          item={item}
          small={item.kind === 'link'}
          className={cn(
            'shrink-0 self-start rounded-lg shadow-[0_10px_26px_-10px_rgba(0,0,0,0.45)]',
            item.kind === 'link' ? 'hidden w-[190px] sm:block' : 'w-[96px] sm:w-[132px]',
            item.kind === 'link' && !item.image && 'sm:flex',
          )}
        />
        <div className="min-w-0 flex-1">
          <h1
            className="text-balance text-[24px] font-bold leading-tight tracking-[-0.01em] [overflow-wrap:anywhere] sm:text-[30px]"
            data-testid="library-item-title"
          >
            {item.title}
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[14px] text-fg-muted">
            <Icon className="size-3.5 shrink-0" aria-hidden />
            <span>
              {[...new Set([item.author, item.siteName])].filter(Boolean).join(' · ') ||
                t(`kinds.${item.kind}`)}
            </span>
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Segments
              label={t('shelves')}
              value={item.status}
              options={LIBRARY_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
              onChange={(status) =>
                status !== item.status && update.mutate({ id: item.id, status })
              }
              testId="library-status"
            />
            <IconButton
              className="size-8"
              aria-label={t(item.favorite ? 'unfavorite' : 'favorite')}
              title={t(item.favorite ? 'unfavorite' : 'favorite')}
              aria-pressed={item.favorite}
              onClick={() => update.mutate({ id: item.id, favorite: !item.favorite })}
              data-testid="library-favorite"
            >
              <Star className={cn(item.favorite && 'fill-current text-[var(--app)]')} />
            </IconButton>
            {item.pageId ? (
              <Link
                href={pageHref(ws, item.pageId)}
                className={ghost}
                data-testid="library-page-open"
              >
                <FileText />
                {t('openPage')}
              </Link>
            ) : (
              <button
                type="button"
                className={ghost}
                disabled={makePage.isPending}
                onClick={() =>
                  makePage.mutate(item.id, {
                    onSuccess: ({ pageId }) => router.push(pageHref(ws, pageId)),
                  })
                }
                data-testid="library-page-make"
              >
                <PendingIcon busy={makePage.isPending} icon={FilePlus2} />
                {t('makePage')}
              </button>
            )}
            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className={ghost}
              >
                <ExternalLink />
                {t('original')}
              </a>
            )}
            <Menu>
              <MenuTrigger asChild>
                <IconButton className="size-8" aria-label={t('menu', { title: item.title })}>
                  <MoreHorizontal />
                </IconButton>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem
                  icon={Pencil}
                  onSelect={() => setEditing(true)}
                  data-testid="library-edit"
                >
                  {t('edit')}
                </MenuItem>
                {item.url && (
                  <MenuItem icon={RefreshCw} onSelect={() => refetch.mutate(item.id)}>
                    {t('refetch')}
                  </MenuItem>
                )}
                <MenuSeparator />
                <MenuItem
                  icon={Trash2}
                  destructive
                  onSelect={() => {
                    if (!window.confirm(t('removeConfirm', { title: item.title }))) return;
                    remove.mutate(item.id, {
                      onSuccess: () => router.push(toolHref(ws, 'library')),
                    });
                  }}
                >
                  {t('remove')}
                </MenuItem>
              </MenuContent>
            </Menu>
          </div>
        </div>
      </header>

      {!reading && item.description && (
        <p className="mt-6 max-w-[68ch] text-[15px] leading-relaxed text-fg-muted">
          {item.description}
        </p>
      )}
      {item.kind === 'link' && !item.article && (
        <div
          className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-dashed border-border px-4 py-4"
          data-testid="library-no-article"
        >
          <p className="min-w-[220px] flex-1 text-[14px] text-fg-muted">{t('noArticle')}</p>
          <button
            type="button"
            className={ghost}
            disabled={refetch.isPending}
            onClick={() => refetch.mutate(item.id)}
          >
            <PendingIcon busy={refetch.isPending} icon={RefreshCw} />
            {t('retry')}
          </button>
        </div>
      )}

      <div
        className={cn(
          'mt-8 grid gap-10',
          reading ? 'lg:grid-cols-[minmax(0,1fr)_250px]' : 'md:grid-cols-[250px_minmax(0,1fr)]',
        )}
      >
        {reading && <ArticleView item={item} article={item.article!} actions={actions} />}
        {reading ? (
          <aside className="flex flex-col gap-7 border-t border-border pt-8 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-48px)] lg:self-start lg:overflow-y-auto lg:border-0 lg:pt-0">
            <Facts ws={ws} item={item} actions={actions} />
            <Note item={item} actions={actions} />
            <Marks item={item} actions={actions} onOpen={jump} />
          </aside>
        ) : (
          <>
            <div className="flex flex-col gap-7">
              <Facts ws={ws} item={item} actions={actions} />
            </div>
            <div className="flex flex-col gap-7">
              <Note item={item} actions={actions} />
              <Marks item={item} actions={actions} />
            </div>
          </>
        )}
      </div>
      {editing && <ItemDialog ws={ws} target={{ item }} onClose={() => setEditing(false)} />}
    </>
  );
}

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-[13px] font-semibold text-fg-muted">{label}</h2>
      {children}
    </section>
  );
}

function Facts({
  ws,
  item,
  actions,
}: {
  ws: string;
  item: LibraryItemDetailDto;
  actions: Actions;
}) {
  const t = useTranslations('library');
  const { update } = actions;
  return (
    <>
      {item.kind !== 'link' && hasLibraryTotal(item.kind) && (
        <Progress item={item} actions={actions} />
      )}
      <Part label={t('rating')}>
        <div className="-ml-1 flex" role="group" aria-label={t('rating')}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={t('stars', { count: n })}
              aria-pressed={item.rating === n}
              onClick={() => update.mutate({ id: item.id, rating: item.rating === n ? null : n })}
              className="p-1 transition-transform active:scale-90 touch:p-1.5"
              data-testid={`library-star-${n}`}
            >
              <Star
                className={cn(
                  'size-6',
                  (item.rating ?? 0) >= n
                    ? 'fill-current text-[var(--app)]'
                    : 'text-fg-subtle opacity-60',
                )}
                strokeWidth={1.6}
              />
            </button>
          ))}
        </div>
      </Part>
      {item.status === 'done' && item.finishedOn && (
        <Part label={t('finishedOn')}>
          <input
            type="date"
            key={item.finishedOn}
            defaultValue={item.finishedOn}
            aria-label={t('finishedOn')}
            onBlur={(e) =>
              e.target.value &&
              e.target.value !== item.finishedOn &&
              update.mutate({ id: item.id, finishedOn: e.target.value })
            }
            className={cn(inputClass, 'w-[170px]')}
            data-testid="library-finished-on"
          />
        </Part>
      )}
      <Tags ws={ws} item={item} actions={actions} />
    </>
  );
}

/** Stand eintragen: Zahl tippen oder in kleinen Schritten weiter */
function Progress({ item, actions }: { item: LibraryItemDetailDto; actions: Actions }) {
  const t = useTranslations('library');
  const [value, setValue] = useState(String(item.progress));
  useEffect(() => setValue(String(item.progress)), [item.progress]);
  const step = item.kind === 'book' ? 10 : 1;
  const share = libraryProgress(item);
  const set = (n: number) => {
    const next = Math.min(item.total ?? 100_000, Math.max(0, Math.round(n) || 0));
    if (next !== item.progress) actions.update.mutate({ id: item.id, progress: next });
    else setValue(String(next));
  };
  return (
    <Part label={t('progress')}>
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          set(Number(value));
        }}
        className="flex items-center gap-2 text-[14px]"
      >
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={item.total ?? 100_000}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => set(Number(value))}
          aria-label={t('position')}
          className={cn(inputClass, 'w-[76px] tabular-nums')}
          data-testid="library-progress"
        />
        {item.total && <span className="text-fg-muted">{t('of', { total: item.total })}</span>}
        <button
          type="button"
          className={cn(ghost, 'ml-auto')}
          aria-label={t('step', { count: step })}
          onClick={() => set(item.progress + step)}
          data-testid="library-step"
        >
          +{step}
        </button>
      </form>
      {share !== null && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-active">
          <div
            className="h-full rounded-full bg-[var(--app)] transition-[width] duration-500"
            style={{ width: `${share * 100}%` }}
          />
        </div>
      )}
    </Part>
  );
}

function Tags({ ws, item, actions }: { ws: string; item: LibraryItemDetailDto; actions: Actions }) {
  const t = useTranslations('library');
  const [text, setText] = useState('');
  const known = libraryTags(useLibrary(ws).data?.items ?? []);
  const set = (tags: string[]) => actions.update.mutate({ id: item.id, tags });
  const add = () => {
    const fresh = text
      .split(',')
      .map((x) =>
        x
          .replace(/^[#\s]+/, '')
          .trim()
          .slice(0, 40),
      )
      .filter((x) => x && !item.tags.some((y) => y.toLowerCase() === x.toLowerCase()));
    if (fresh.length) set([...item.tags, ...fresh].slice(0, 20));
    setText('');
  };
  return (
    <Part label={t('tags')}>
      <div className="flex flex-wrap gap-1.5">
        {item.tags.map((tag) => (
          <span
            key={tag}
            className="flex h-7 max-w-full items-center gap-0.5 rounded-full bg-[color-mix(in_srgb,var(--app)_17%,transparent)] pl-2.5 pr-1 text-[13px] touch:h-9"
            data-testid="library-tag"
          >
            <span className="truncate">{tag}</span>
            <button
              type="button"
              aria-label={t('removeTag', { tag })}
              onClick={() => set(item.tags.filter((x) => x !== tag))}
              className="rounded-full p-1 opacity-60 hover:bg-hover hover:opacity-100"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={add}
            list="library-tags"
            maxLength={200}
            placeholder={t('addTag')}
            aria-label={t('addTag')}
            className="h-7 w-[210px] max-w-full rounded-full bg-transparent px-2 text-[13px] outline-none placeholder:text-fg-subtle hover:bg-hover focus:bg-hover touch:h-9 touch:text-[16px]"
            data-testid="library-tag-input"
          />
          <datalist id="library-tags">
            {known
              .filter((k) => !item.tags.includes(k))
              .map((k) => (
                <option key={k} value={k} />
              ))}
          </datalist>
        </form>
      </div>
    </Part>
  );
}

/** Notiz speichert sich kurz nach dem Tippen von selbst */
function Note({ item, actions }: { item: LibraryItemDetailDto; actions: Actions }) {
  const t = useTranslations('library');
  const [text, setText] = useState(item.note);
  const { mutate } = actions.update;
  const pending = useRef<string | null>(null);
  const flush = useRef(() => {});
  flush.current = () => {
    if (pending.current === null) return;
    mutate({ id: item.id, note: pending.current });
    pending.current = null;
  };
  useEffect(() => {
    if (pending.current === null) return;
    const timer = setTimeout(() => flush.current(), 800);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => () => flush.current(), []);
  return (
    <Part label={t('note')}>
      <textarea
        value={text}
        onChange={(e) => {
          pending.current = e.target.value;
          setText(e.target.value);
        }}
        onBlur={() => flush.current()}
        rows={3}
        maxLength={10_000}
        placeholder={t('notePlaceholder')}
        aria-label={t('note')}
        className={cn(
          inputClass,
          'h-auto max-h-[320px] min-h-[84px] resize-none py-2 leading-relaxed [field-sizing:content]',
        )}
        data-testid="library-note"
      />
    </Part>
  );
}

function Marks({
  item,
  actions,
  onOpen,
}: {
  item: LibraryItemDetailDto;
  actions: Actions;
  onOpen?: (id: string) => void;
}) {
  const t = useTranslations('library');
  const [text, setText] = useState('');
  const { mark, unmark } = actions;
  return (
    <Part
      label={`${t('highlights')}${item.highlights.length ? ` (${item.highlights.length})` : ''}`}
    >
      <ul className="flex flex-col gap-2" data-testid="library-marks">
        {item.highlights.map((h) => (
          <Quote
            key={h.id}
            text={h.text}
            onOpen={onOpen && h.block !== null ? () => onOpen(h.id) : undefined}
            onRemove={() => unmark.mutate({ id: item.id, highlightId: h.id })}
          />
        ))}
      </ul>
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim() || mark.isPending) return;
          mark.mutate(
            { id: item.id, marks: [{ text: text.trim() }] },
            { onSuccess: () => setText('') },
          );
        }}
        className={cn(item.highlights.length && 'mt-2')}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={1}
          maxLength={5000}
          placeholder={t('quotePlaceholder')}
          aria-label={t('quote')}
          className={cn(
            inputClass,
            'h-auto min-h-9 resize-none py-[7px] leading-snug [field-sizing:content]',
          )}
          data-testid="library-quote-input"
        />
        {text.trim() && (
          <button
            type="submit"
            className={cn(ghost, 'mt-2')}
            disabled={mark.isPending}
            data-testid="library-quote-save"
          >
            {t('addShort')}
          </button>
        )}
      </form>
    </Part>
  );
}
