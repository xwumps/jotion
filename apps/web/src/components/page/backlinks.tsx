'use client';

import type {
  BacklinkContextDto,
  BacklinkDto,
  SnippetDto,
  UnlinkedMentionDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiGet } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { useMe } from '../app/providers';
import { Highlighted } from '../ui/highlighted';
import { PageIcon } from './page-icon';

const SHOW_EVENT = 'jotion:show-mentions';
/** Klappt die Verweise der offenen Seite samt Erwähnungen ohne Link auf (Seitenmenü). */
export const showMentions = () => window.dispatchEvent(new Event(SHOW_EVENT));

/**
 * "N Rückverweise" unter dem Titel, aufklappbar zur Liste der verweisenden Seiten mit den
 * Textstellen. Darunter, erst auf Wunsch geladen: Seiten, die den Titel nur im Text nennen.
 */
export function Backlinks({ pageId, workspaceId }: { pageId: string; workspaceId: string }) {
  const t = useTranslations('database.row');
  const tb = useTranslations('backlinks');
  const guest = !!useMe().user.isGuest;
  const [open, setOpen] = useState(false);
  const [unlinked, setUnlinked] = useState(false);
  const query = useQuery({
    queryKey: ['backlinks', pageId],
    queryFn: () => apiGet<BacklinkDto[]>(`/pages/${pageId}/backlinks`),
    staleTime: 0,
  });
  const context = useQuery({
    queryKey: ['backlinks', pageId, 'context'],
    queryFn: () => apiGet<BacklinkContextDto>(`/pages/${pageId}/backlinks/context`),
    enabled: open && !guest && !!query.data?.length,
    staleTime: 0,
  });
  const mentions = useQuery({
    queryKey: ['backlinks', pageId, 'unlinked'],
    queryFn: () => apiGet<UnlinkedMentionDto[]>(`/pages/${pageId}/unlinked-mentions`),
    enabled: open && unlinked,
    staleTime: 0,
  });
  useEffect(() => {
    const show = () => {
      setOpen(true);
      setUnlinked(true);
    };
    window.addEventListener(SHOW_EVENT, show);
    return () => window.removeEventListener(SHOW_EVENT, show);
  }, []);

  const links = query.data ?? [];
  if (!links.length && !open) return null;
  return (
    <div className="mb-1 mt-1 flex flex-col" data-testid="backlinks">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex h-7 w-fit items-center gap-1.5 rounded-md px-1.5 text-[14px] text-fg-subtle hover:bg-hover"
        data-testid="backlinks-toggle"
      >
        <ArrowUpLeft className="size-4" />
        {links.length ? t('backlinks', { count: links.length }) : tb('none')}
      </button>
      {open && (
        <div className="mb-3 ml-1 mt-0.5 flex flex-col">
          <ul className="flex flex-col">
            {links.map((b) => (
              <Source
                key={b.id}
                ws={workspaceId}
                page={b}
                testId="backlink"
                snippets={context.data?.[b.id]}
              />
            ))}
          </ul>
          {!guest && (
            <button
              type="button"
              onClick={() => setUnlinked((o) => !o)}
              aria-expanded={unlinked}
              className="flex h-7 w-fit items-center gap-1 rounded-md px-1.5 text-[13px] text-fg-subtle hover:bg-hover"
              data-testid="unlinked-toggle"
            >
              <ChevronRight
                className={cn('size-3.5 transition-transform', unlinked && 'rotate-90')}
              />
              {tb('unlinked')}
              {mentions.data && ` (${mentions.data.length})`}
            </button>
          )}
          {unlinked && mentions.isSuccess && (
            <ul className="flex flex-col" data-testid="unlinked-mentions">
              {mentions.data.map((m) => (
                <Source
                  key={m.id}
                  ws={workspaceId}
                  page={m}
                  testId="unlinked-mention"
                  snippets={[m]}
                />
              ))}
              {!mentions.data.length && (
                <li className="px-1.5 py-1 text-[13px] text-fg-subtle">{tb('noUnlinked')}</li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function Source({
  ws,
  page,
  snippets,
  testId,
}: {
  ws: string;
  page: Omit<BacklinkDto, 'path'> & { path?: string };
  snippets?: SnippetDto[];
  testId: string;
}) {
  const tp = useTranslations('page');
  return (
    <li>
      <Link
        href={pageHref(ws, page.id)}
        className="flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[14px] hover:bg-hover"
        data-testid={testId}
      >
        <PageIcon icon={page.icon} size={16} />
        <span className="truncate underline decoration-fg/20 underline-offset-2">
          {page.title || tp('untitled')}
        </span>
        {page.path && <span className="truncate text-[12px] text-fg-subtle">{page.path}</span>}
      </Link>
      {snippets?.map((s) => (
        <Link
          key={s.blockId}
          href={`${pageHref(ws, page.id)}#${encodeURIComponent(s.blockId)}`}
          className="mb-1 ml-[13px] block rounded-r-md border-l-2 border-border py-0.5 pl-3 pr-1.5 text-[13px] leading-snug text-fg-muted hover:bg-hover"
          data-testid="backlink-snippet"
        >
          <span className="line-clamp-2">
            <Highlighted text={s.text} ranges={s.highlights} />
          </span>
        </Link>
      ))}
    </li>
  );
}
