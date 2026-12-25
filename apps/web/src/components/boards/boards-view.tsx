'use client';

import type { BoardSummaryDto, CreateBoardInput, PageDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Lock, MoreHorizontal, Plus, Search, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { memo, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPost, errorMessage } from '@/lib/api-client';
import { pageHref, relativeTime } from '@/lib/format';
import { invalidateTree } from '@/lib/hooks';
import { usePageCommands } from '@/lib/page-commands';
import { qk } from '@/lib/query-keys';
import { PageIcon } from '../page/page-icon';
import { ToolPage } from '../tools/tool-page';
import { IconButton } from '../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';
import { parseElements } from './board-store';
import { BoardPicture } from './element-view';
import { BOARD_TEMPLATES, templateElements, type BoardTemplate } from './templates';

/** Unter so vielen Boards findet man auch ohne Suche alles */
const SEARCH_FROM = 9;

/** Alle Whiteboards mit Vorschau und Vorlagen für ein neues */
export function BoardsView({ ws }: { ws: string }) {
  const t = useTranslations('boards');
  const router = useRouter();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const { data } = useQuery({
    queryKey: qk.boards(ws),
    queryFn: () => apiGet<BoardSummaryDto[]>(`/workspaces/${ws}/boards`),
    refetchOnMount: 'always',
  });
  const create = useMutation({
    mutationFn: (id: BoardTemplate) =>
      apiPost<PageDto>(`/workspaces/${ws}/boards`, {
        title: id === 'blank' ? '' : t(`templates.${id}.name`),
        elements: templateElements(id, (k) => t(`content.${k}`)).map((e) => ({ ...e })),
      } satisfies CreateBoardInput),
    onSuccess: (page) => {
      invalidateTree(qc, ws);
      router.push(pageHref(ws, page.id));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const shown = data?.filter((b) =>
    (b.title || t('untitled')).toLowerCase().includes(q.trim().toLowerCase()),
  );
  const empty = data?.length === 0;

  return (
    <ToolPage
      ws={ws}
      id="boards"
      wide
      actions={
        <button
          type="button"
          disabled={create.isPending}
          onClick={() => create.mutate('blank')}
          className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-60"
          data-testid="boards-new"
        >
          <Plus className="size-4" />
          <span className="max-sm:sr-only">{t('new')}</span>
        </button>
      }
    >
      <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 pt-4 sm:px-14">
        {empty && (
          <div className="mb-8 mt-4 text-center" data-testid="boards-empty">
            <h2 className="text-[24px] font-semibold tracking-tight">{t('emptyTitle')}</h2>
            <p className="mx-auto mt-2 max-w-[460px] text-[15px] leading-relaxed text-fg-muted">
              {t('empty')}
            </p>
          </div>
        )}
        <h2 className="mb-2 text-[13px] font-medium text-fg-subtle">{t('start')}</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {BOARD_TEMPLATES.map((id) => (
            <li key={id}>
              <button
                type="button"
                disabled={create.isPending}
                onClick={() => create.mutate(id)}
                className="group w-full text-left disabled:opacity-60"
                data-testid={`boards-template-${id}`}
              >
                <TemplatePreview id={id} />
                <span className="mt-2 block text-[14px] font-medium">
                  {t(`templates.${id}.name`)}
                </span>
                <span className="block text-[13px] text-fg-subtle">
                  {t(`templates.${id}.hint`)}
                </span>
              </button>
            </li>
          ))}
        </ul>

        {!empty && (
          <>
            <div className="mb-2 mt-10 flex h-8 items-center justify-between gap-3">
              <h2 className="text-[13px] font-medium text-fg-subtle">{t('yours')}</h2>
              {(data?.length ?? 0) >= SEARCH_FROM && (
                <label className="flex h-8 w-full max-w-[240px] items-center gap-2 rounded-lg border border-border px-2.5 text-[14px] focus-within:border-accent">
                  <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={t('search')}
                    aria-label={t('search')}
                    className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-subtle"
                    data-testid="boards-search"
                  />
                </label>
              )}
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {!shown &&
                [0, 1, 2].map((i) => (
                  <li key={i} className="h-[232px] animate-pulse rounded-2xl bg-hover" />
                ))}
              {shown?.map((b) => (
                <BoardCard key={b.pageId} ws={ws} board={b} />
              ))}
            </ul>
            {shown?.length === 0 && (
              <p className="py-6 text-center text-[14px] text-fg-subtle">{t('noMatch')}</p>
            )}
          </>
        )}
      </div>
    </ToolPage>
  );
}

const paper =
  'relative overflow-hidden rounded-xl border border-border bg-[var(--board-bg)] transition-[transform,box-shadow] duration-200 group-hover:-translate-y-0.5 group-hover:shadow-[0_8px_24px_rgba(15,15,15,0.1)] motion-reduce:transform-none';

const TemplatePreview = memo(function TemplatePreview({ id }: { id: BoardTemplate }) {
  const t = useTranslations('boards');
  // Text wird im Browser gemessen: erst nach dem ersten Zeichnen
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const elements = useMemo(
    () => (ready ? templateElements(id, (k) => t(`content.${k}`)) : []),
    [ready, id, t],
  );
  return (
    <span className={cn(paper, 'flex aspect-[4/3] items-center justify-center p-2')}>
      {id === 'blank' ? (
        <Plus className="size-7 text-[var(--c-orange)] transition-transform group-hover:scale-125" />
      ) : (
        <BoardPicture elements={elements} className="size-full" />
      )}
    </span>
  );
});

function BoardCard({ ws, board }: { ws: string; board: BoardSummaryDto }) {
  const t = useTranslations('boards');
  const locale = useLocale();
  const qc = useQueryClient();
  const cmd = usePageCommands(ws);
  const elements = useMemo(() => parseElements(board.preview), [board.preview]);
  const name = board.title || t('untitled');
  const refresh = () => void qc.invalidateQueries({ queryKey: qk.boards(ws) });
  return (
    <li className="group relative" data-testid="boards-card" data-name={name}>
      <Link href={pageHref(ws, board.pageId)} className="block rounded-xl">
        <span className={cn(paper, 'block h-[172px] p-3')}>
          {elements.length ? (
            <BoardPicture elements={elements} className="size-full" tiny />
          ) : (
            <span className="flex size-full items-center justify-center text-[13px] text-fg-subtle">
              {t('emptyBoard')}
            </span>
          )}
        </span>
        <span className="mt-2.5 flex items-start gap-2 pr-9">
          <PageIcon icon={board.icon} size={18} className="mt-px" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium">{name}</span>
            <span className="flex items-center gap-1 truncate text-[12px] text-fg-subtle">
              {board.private && <Lock className="size-3 shrink-0" aria-label={t('private')} />}
              {relativeTime(board.lastEditedAt, locale)}
              {` · ${t('count', { count: board.count })}`}
            </span>
          </span>
        </span>
      </Link>
      <Menu>
        <MenuTrigger asChild>
          <IconButton
            className="absolute bottom-1 right-0 size-8"
            aria-label={t('menu', { name })}
            data-testid="boards-card-menu"
          >
            <MoreHorizontal />
          </IconButton>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem icon={ExternalLink} onSelect={() => cmd.openInNewTab(board.pageId)}>
            {t('openNewTab')}
          </MenuItem>
          <MenuItem
            icon={Plus}
            onSelect={() => void cmd.duplicate(board.pageId, false).then(refresh)}
          >
            {t('duplicate')}
          </MenuItem>
          <MenuItem
            icon={Trash2}
            destructive
            onSelect={() => cmd.trashWithUndo(board.pageId)}
            data-testid="boards-card-trash"
          >
            {t('trash')}
          </MenuItem>
        </MenuContent>
      </Menu>
    </li>
  );
}
