'use client';

import {
  CARD_STATS_WEEKS,
  type CardDeckDto,
  type CardOverviewDto,
  type PageDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FilePlus2,
  FileText,
  Flame,
  GalleryVerticalEnd,
  MoreHorizontal,
  Play,
  Plus,
  Repeat,
  Search,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPost, apiPut, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { invalidateTree } from '@/lib/hooks';
import { qk } from '@/lib/query-keys';
import { pickPage } from '@/lib/quick-search-store';
import { toolHref } from '@/lib/tools';
import { PageIcon } from '../../page/page-icon';
import { Dialog, DialogContent } from '../../ui/dialog';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/menu';
import { ToolPage } from '../tool-page';
import { AddCardsDialog } from './add-dialog';
import { Games } from './games';

const primary =
  'flex h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover';

/** Karteikarten: was heute dran ist, alle Stapel, Statistik */
export function CardsView({ ws }: { ws: string }) {
  const t = useTranslations('cards');
  const qc = useQueryClient();
  const [adding, setAdding] = useState<Pick<CardDeckDto, 'pageId' | 'title'> | null>(null);
  const [creating, setCreating] = useState(false);
  const { data } = useQuery({
    queryKey: qk.cards(ws),
    queryFn: () => apiGet<CardOverviewDto>(`/workspaces/${ws}/cards`),
    refetchOnMount: 'always',
  });

  const setDeck = useMutation({
    mutationFn: ({ id, deck }: { id: string; deck: boolean }) =>
      apiPatch<PageDto>(`/pages/${id}`, { settings: { deck } }),
    onSuccess: (page, { deck }) => {
      qc.setQueryData(qk.page(page.id), page);
      void qc.invalidateQueries({ queryKey: qk.cards(ws) });
      toast.success(t(deck ? 'deckOn' : 'deckRemoved'), {
        ...(deck ? { description: t('deckHint') } : {}),
      });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const fromPage = async () => {
    const id = await pickPage('deck');
    if (id) setDeck.mutate({ id, deck: true });
  };

  const newDeck = (className?: string) => (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex h-8 items-center gap-1.5 rounded-md px-2 text-[14px] text-fg-muted hover:bg-hover',
            className,
          )}
          data-testid="cards-new-deck"
        >
          <Plus className="size-4 shrink-0" />
          <span className="whitespace-nowrap">{t('newDeck')}</span>
        </button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem
          icon={FilePlus2}
          onSelect={() => setCreating(true)}
          data-testid="cards-create-deck"
        >
          {t('newDeck')}
        </MenuItem>
        <MenuItem icon={Search} onSelect={() => void fromPage()} data-testid="cards-from-page">
          {t('fromPage')}
        </MenuItem>
      </MenuContent>
    </Menu>
  );

  // Dialoge stehen immer an derselben Stelle: sie bleiben offen, wenn der erste Stapel dazukommt
  return (
    <ToolPage ws={ws} id="cards" actions={!!data?.decks.length && newDeck()}>
      {!data ? (
        <div className="h-28 animate-pulse rounded-2xl bg-hover" />
      ) : data.decks.length ? (
        <Overview
          ws={ws}
          data={data}
          onAdd={setAdding}
          onRemove={(id) => setDeck.mutate({ id, deck: false })}
        />
      ) : (
        <div
          className="mx-auto flex max-w-[480px] flex-col items-center gap-3 pt-12 text-center"
          data-testid="cards-empty"
        >
          <GalleryVerticalEnd className="size-9 text-fg-subtle" aria-hidden />
          <h2 className="text-[18px] font-semibold">{t('emptyTitle')}</h2>
          <p className="text-[14px] leading-relaxed text-fg-muted">{t('empty')}</p>
          {newDeck(cn(primary, 'mt-2 h-10 rounded-lg px-4 text-white hover:bg-accent-hover'))}
        </div>
      )}
      {adding && <AddCardsDialog ws={ws} deck={adding} onClose={() => setAdding(null)} />}
      {creating && (
        <CreateDeckDialog
          ws={ws}
          onClose={() => setCreating(false)}
          onCreated={(deck) => {
            setCreating(false);
            setAdding(deck);
          }}
        />
      )}
    </ToolPage>
  );
}

function Overview({
  ws,
  data,
  onAdd,
  onRemove,
}: {
  ws: string;
  data: CardOverviewDto;
  onAdd: (deck: CardDeckDto) => void;
  onRemove: (pageId: string) => void;
}) {
  const t = useTranslations('cards');
  const router = useRouter();
  const learn = `${toolHref(ws, 'cards')}/learn`;
  const due = data.decks.reduce((n, d) => n + d.due, 0);
  const allFresh = data.decks.reduce((n, d) => n + d.fresh, 0);
  const fresh = Math.min(allFresh, data.newLeft);
  return (
    <>
      <section className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-2xl border border-border p-5">
        <div className="min-w-0 flex-1 basis-[220px]">
          <h2 className="text-[22px] font-semibold tracking-tight" data-testid="cards-today">
            {t('today', { count: due + fresh })}
          </h2>
          <p className="mt-0.5 text-[14px] text-fg-muted">
            {due + fresh > 0
              ? t('todaySplit', { due, fresh })
              : t(allFresh ? 'limitReached' : 'allDone')}
          </p>
        </div>
        {due + fresh > 0 && (
          <Link
            href={learn}
            className={cn(primary, 'w-full sm:w-auto')}
            data-testid="cards-learn-all"
          >
            <Play className="size-4" />
            {t('learnAll')}
          </Link>
        )}
      </section>

      <Games ws={ws} decks={data.decks} />

      <section className="mt-8">
        <h2 className="mb-1 text-[13px] font-medium text-fg-subtle">{t('decks')}</h2>
        <ul className="divide-y divide-border">
          {data.decks.map((d) => {
            const name = d.title || t('untitled');
            const freshToday = Math.min(d.fresh, data.newLeft);
            return (
              <li key={d.pageId} className="flex items-center gap-2 py-1" data-testid="cards-deck">
                <Link
                  href={d.due + freshToday ? `${learn}?deck=${d.pageId}` : pageHref(ws, d.pageId)}
                  aria-label={d.due + freshToday ? t('learnDeck', { name }) : name}
                  className="-ml-2 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-hover"
                  data-testid={`cards-deck-${name}`}
                >
                  <PageIcon icon={d.icon} size={20} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{name}</span>
                    <span className="block text-[13px] text-fg-subtle">
                      {t('cardCount', { count: d.total })}
                    </span>
                  </span>
                  <span className="flex shrink-0 gap-3 text-[13px] tabular-nums">
                    {d.due > 0 && (
                      <span className="font-medium text-[var(--c-orange)]">
                        {t('dueCount', { count: d.due })}
                      </span>
                    )}
                    {d.fresh > 0 && (
                      <span className="text-[var(--c-blue)]">
                        {t('freshCount', { count: d.fresh })}
                      </span>
                    )}
                  </span>
                </Link>
                {d.canEdit && (
                  <IconButton
                    className="size-8"
                    aria-label={`${t('addCards')}: ${name}`}
                    title={t('addCards')}
                    onClick={() => onAdd(d)}
                    data-testid={`cards-add-${name}`}
                  >
                    <Plus />
                  </IconButton>
                )}
                <Menu>
                  <MenuTrigger asChild>
                    <IconButton
                      className="size-8"
                      aria-label={t('deckMenu', { name })}
                      data-testid={`cards-menu-${name}`}
                    >
                      <MoreHorizontal />
                    </IconButton>
                  </MenuTrigger>
                  <MenuContent align="end">
                    <MenuItem icon={FileText} onSelect={() => router.push(pageHref(ws, d.pageId))}>
                      {t('openPage')}
                    </MenuItem>
                    <MenuItem
                      icon={Repeat}
                      disabled={!d.total}
                      onSelect={() => router.push(`${learn}?deck=${d.pageId}&all=1`)}
                      data-testid="cards-practice"
                    >
                      {t('practice')}
                    </MenuItem>
                    {d.canEdit && (
                      <>
                        <MenuSeparator />
                        <MenuItem icon={X} onSelect={() => onRemove(d.pageId)}>
                          {t('removeDeck')}
                        </MenuItem>
                      </>
                    )}
                  </MenuContent>
                </Menu>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[13px] text-fg-subtle">{t('howto')}</p>
      </section>
      <Stats ws={ws} data={data} />
    </>
  );
}

function Stats({ ws, data }: { ws: string; data: CardOverviewDto }) {
  const t = useTranslations('cards');
  const locale = useLocale();
  const qc = useQueryClient();
  const [limit, setLimit] = useState(String(data.newPerDay));
  const weeks = Array.from({ length: CARD_STATS_WEEKS }, (_, i) => {
    const days = data.days.slice(i * 7, i * 7 + 7);
    return { day: days[0]!.day, count: days.reduce((n, d) => n + d.count, 0) };
  });
  const reviews = weeks.reduce((n, w) => n + w.count, 0);
  const max = Math.max(1, ...weeks.map((w) => w.count));
  const save = async () => {
    const n = Math.min(999, Math.max(0, Math.round(Number(limit))));
    if (!limit.trim() || Number.isNaN(n)) return setLimit(String(data.newPerDay));
    setLimit(String(n));
    if (n === data.newPerDay) return;
    try {
      await apiPut(`/workspaces/${ws}/cards/settings`, { newPerDay: n });
      void qc.invalidateQueries({ queryKey: qk.cards(ws) });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <section className="mt-10" aria-label={t('stats')}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px]">
        <h2 className="flex items-center gap-1.5 font-medium" data-testid="cards-streak">
          <Flame
            className={cn('size-4', data.streak ? 'text-[var(--c-orange)]' : 'text-fg-subtle')}
            aria-hidden
          />
          {t('streak', { count: data.streak })}
        </h2>
        <span className="text-fg-subtle">
          {reviews > 0 && `${t('lastWeeks', { count: CARD_STATS_WEEKS })}: `}
          {t('reviews', { count: reviews })}
        </span>
      </div>
      {reviews > 0 && (
        <div className="mt-3 flex h-20 items-end gap-1.5">
          {weeks.map((w) => {
            const label = t('weekOf', {
              date: new Date(`${w.day}T12:00:00`).toLocaleDateString(locale, {
                day: 'numeric',
                month: 'short',
              }),
              count: w.count,
            });
            return (
              <div key={w.day} className="flex h-full flex-1 items-end" title={label}>
                <div
                  className={cn('w-full rounded-t', w.count ? 'bg-accent/70' : 'bg-hover')}
                  style={{ height: w.count ? `${Math.max(5, (w.count / max) * 100)}%` : 3 }}
                />
                <span className="sr-only">{label}</span>
              </div>
            );
          })}
        </div>
      )}
      <label className="mt-6 flex items-center justify-between gap-3 text-[14px]">
        {t('newPerDay')}
        <input
          type="number"
          min={0}
          max={999}
          inputMode="numeric"
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className={cn(inputClass, 'w-20 text-right tabular-nums')}
          data-testid="cards-new-per-day"
        />
      </label>
    </section>
  );
}

/** Neue private Seite, die gleich ein Stapel ist */
function CreateDeckDialog({
  ws,
  onClose,
  onCreated,
}: {
  ws: string;
  onClose: () => void;
  onCreated: (deck: { pageId: string; title: string }) => void;
}) {
  const t = useTranslations('cards');
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const create = useMutation({
    mutationFn: async () => {
      const page = await apiPost<PageDto>(`/workspaces/${ws}/pages`, {
        title: title.trim(),
        scope: 'PRIVATE',
      });
      return apiPatch<PageDto>(`/pages/${page.id}`, { settings: { deck: true } });
    },
    onSuccess: (page) => {
      invalidateTree(qc, ws);
      void qc.invalidateQueries({ queryKey: qk.cards(ws) });
      onCreated({ pageId: page.id, title: page.title });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t('newDeck')} description={t('howto')}>
        <form
          method="post"
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim() && !create.isPending) create.mutate();
          }}
        >
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder={t('newDeckName')}
            aria-label={t('newDeckName')}
            className={inputClass}
            data-testid="cards-deck-name"
          />
          <button
            type="submit"
            disabled={!title.trim() || create.isPending}
            className="h-9 shrink-0 rounded-lg bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            data-testid="cards-deck-create"
          >
            {t('createDeck')}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
