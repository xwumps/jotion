'use client';

import type { BacklinkDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { apiGet } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { PageIcon } from './page-icon';

/** "N Rückverweise" unter dem Titel, aufklappbar zur Liste der verweisenden Seiten. */
export function Backlinks({ pageId, workspaceId }: { pageId: string; workspaceId: string }) {
  const t = useTranslations('database.row');
  const tp = useTranslations('page');
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ['backlinks', pageId],
    queryFn: () => apiGet<BacklinkDto[]>(`/pages/${pageId}/backlinks`),
    staleTime: 0,
  });
  const links = query.data ?? [];
  if (!links.length) return null;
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
        {t('backlinks', { count: links.length })}
      </button>
      {open && (
        <ul className="ml-1 mt-0.5 flex flex-col">
          {links.map((b) => (
            <li key={b.id}>
              <Link
                href={pageHref(workspaceId, b.id)}
                className={cn(
                  'flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[14px] hover:bg-hover',
                )}
                data-testid="backlink"
              >
                <PageIcon icon={b.icon} size={16} />
                <span className="truncate underline decoration-fg/20 underline-offset-2">
                  {b.title || tp('untitled')}
                </span>
                {b.path && <span className="truncate text-[12px] text-fg-subtle">{b.path}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
