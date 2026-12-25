'use client';

import { TAG_PAGES_MAX, type ContentSearchResultDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, Hash, Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { apiGet, errorMessage } from '@/lib/api-client';
import { pageHref, relativeTime } from '@/lib/format';
import { matchTags, useTags } from '@/lib/tags';
import { tagHref, toolHref } from '@/lib/tools';
import { PageIcon } from '../page/page-icon';
import { Highlighted } from '../ui/highlighted';
import { ToolPage } from './tool-page';

/** Alle Tags mit Anzahl, daneben die Seiten des gewählten Tags (auf dem Handy nacheinander) */
export function TagsView({ ws, tag }: { ws: string; tag?: string }) {
  const t = useTranslations('tagsTool');
  const [filter, setFilter] = useState('');
  const query = useTags(ws);
  const all = query.data ?? [];
  const shown = filter.trim() ? matchTags(all, filter, 500) : all;
  const current = tag?.toLowerCase();

  return (
    <ToolPage ws={ws} id="tags">
      {query.isSuccess && !all.length && !tag ? (
        <p className="max-w-[420px] text-[14px] text-fg-muted" data-testid="tags-empty">
          {t('empty')}
        </p>
      ) : (
        <div className="flex gap-10">
          <nav
            aria-label={t('list')}
            className={cn('w-full shrink-0 md:block md:w-[230px]', tag && 'hidden')}
          >
            <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-border px-2">
              <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={t('search')}
                aria-label={t('search')}
                className="h-8 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-fg-subtle touch:h-10 touch:text-[16px]"
                data-testid="tags-filter"
              />
            </div>
            {query.isError && (
              <p className="text-[14px] text-fg-muted">{errorMessage(query.error)}</p>
            )}
            {query.isSuccess && !shown.length && (
              <p className="px-2 text-[14px] text-fg-subtle">{t('noMatch')}</p>
            )}
            <ul>
              {shown.map((x) => {
                const parts = x.label.split('/');
                // Gefiltert fehlt der Tag darüber: dann den ganzen Namen zeigen
                const nested = !filter.trim() && parts.length > 1;
                return (
                  <li key={x.tag}>
                    <Link
                      href={tagHref(ws, x.tag)}
                      aria-current={x.tag === current ? 'page' : undefined}
                      className={cn(
                        'flex h-8 items-center gap-1.5 rounded-md pr-2 text-[14px] hover:bg-hover touch:h-10',
                        x.tag === current && 'bg-active font-medium',
                      )}
                      style={{ paddingLeft: 8 + (nested ? (parts.length - 1) * 16 : 0) }}
                      data-testid="tag-item"
                      data-tag={x.tag}
                    >
                      <Hash className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">
                        {nested ? parts.at(-1) : x.label}
                      </span>
                      <span className="text-[12px] tabular-nums text-fg-subtle">{x.count}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          {tag ? (
            <TagPages ws={ws} tag={tag} />
          ) : (
            <p className="hidden pt-1.5 text-[14px] text-fg-subtle md:block">{t('choose')}</p>
          )}
        </div>
      )}
    </ToolPage>
  );
}

function TagPages({ ws, tag }: { ws: string; tag: string }) {
  const t = useTranslations('tagsTool');
  const tc = useTranslations('common');
  const locale = useLocale();
  const query = useQuery({
    queryKey: ['tags', ws, 'pages', tag.toLowerCase()],
    queryFn: () =>
      apiGet<ContentSearchResultDto[]>(
        `/workspaces/${ws}/tags/pages?tag=${encodeURIComponent(tag)}`,
      ),
    staleTime: 0,
  });
  const pages = query.data;
  return (
    <section className="min-w-0 flex-1" data-testid="tag-pages">
      <Link
        href={toolHref(ws, 'tags')}
        className="-ml-1.5 mb-2 flex h-9 w-fit items-center gap-1 rounded-md px-1.5 text-[14px] text-fg-muted hover:bg-hover md:hidden"
      >
        <ChevronLeft className="size-4" />
        {t('back')}
      </Link>
      <h2 className="break-words text-[20px] font-semibold">#{tag}</h2>
      {query.isError && <p className="text-[14px] text-fg-muted">{errorMessage(query.error)}</p>}
      {pages && (
        <p className="mb-2 text-[13px] text-fg-subtle">
          {pages.length < TAG_PAGES_MAX
            ? t('pages', { count: pages.length })
            : t('more', { max: TAG_PAGES_MAX })}
        </p>
      )}
      <ul className="-mx-2">
        {pages?.map((p) => (
          <li key={p.id}>
            <Link
              href={`${pageHref(ws, p.id)}${p.blockId ? `#${encodeURIComponent(p.blockId)}` : ''}`}
              className="flex gap-2.5 rounded-lg px-2 py-2 hover:bg-hover"
              data-testid="tag-page"
            >
              <span className="mt-0.5 shrink-0">
                <PageIcon icon={p.icon} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-[14px] font-medium">
                    {p.title || tc('untitled')}
                  </span>
                  <span className="ml-auto shrink-0 text-[12px] text-fg-subtle">
                    {relativeTime(p.lastEditedAt, locale)}
                  </span>
                </span>
                {p.path && (
                  <span className="block truncate text-[12px] text-fg-subtle">{p.path}</span>
                )}
                {p.snippet && (
                  <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-fg-muted">
                    <Highlighted text={p.snippet} ranges={p.highlights} />
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
