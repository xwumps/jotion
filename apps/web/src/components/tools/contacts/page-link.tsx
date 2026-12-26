'use client';

import type { ContactDto, MentionCandidatesDto, PageSummaryDto } from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FilePlus, Link2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPost, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { PageIcon } from '../../page/page-icon';
import { IconButton } from '../../ui/icon-button';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import type { ContactActions } from './use-contacts';

/** Verknüpfte Seite: öffnen, lösen, vorhandene wählen oder eine neue private anlegen */
export function PageLink({
  ws,
  contact: c,
  actions,
}: {
  ws: string;
  contact: ContactDto;
  actions: ContactActions;
}) {
  const t = useTranslations('contacts');
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const link = (pageId: string | null) => {
    actions.update.mutate({ id: c.id, pageId });
    setOpen(false);
    setText('');
  };
  const pages = useQuery({
    enabled: open,
    queryKey: ['mention-candidates', ws, text],
    queryFn: () =>
      apiGet<MentionCandidatesDto>(
        `/workspaces/${ws}/mention-candidates?q=${encodeURIComponent(text)}`,
      ),
    placeholderData: (prev) => prev,
  });
  const make = useMutation({
    mutationFn: () =>
      apiPost<PageSummaryDto>(`/workspaces/${ws}/pages`, {
        title: c.name,
        icon: c.icon ?? { type: 'emoji', value: '👤' },
      }),
    onSuccess: (page) => {
      link(page.id);
      void qc.invalidateQueries({ queryKey: qk.sidebar(ws) });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const row =
    'flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover focus-visible:bg-hover outline-none touch:min-h-11';

  if (c.page)
    return (
      <div className="flex items-center gap-1">
        <Link
          href={pageHref(ws, c.page.id)}
          className="-ml-1.5 flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 text-[15px] font-medium hover:bg-hover touch:h-11"
          data-testid="contact-page"
        >
          <PageIcon icon={c.page.icon} />
          <span className="truncate">{c.page.title || t('untitled')}</span>
        </Link>
        <IconButton
          aria-label={t('unlinkPage')}
          title={t('unlinkPage')}
          onClick={() => link(null)}
          data-testid="contact-page-remove"
        >
          <X />
        </IconButton>
      </div>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="-ml-1.5 flex h-9 items-center gap-2 rounded-lg px-1.5 text-[14px] text-fg-muted hover:bg-hover hover:text-fg touch:h-11"
          data-testid="contact-page-link"
        >
          <Link2 className="size-4" />
          {t('linkPage')}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-1.5" aria-label={t('linkPage')}>
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('findPage')}
          aria-label={t('findPage')}
          className="mb-1 h-8 w-full rounded-lg border border-border bg-bg px-2.5 text-[14px] outline-none focus:border-accent touch:h-11 touch:text-[16px]"
          data-testid="contact-page-search"
        />
        <button
          type="button"
          onClick={() => make.mutate()}
          disabled={make.isPending}
          className={row}
          data-testid="contact-page-make"
        >
          <FilePlus className="size-4 shrink-0 text-fg-muted" />
          <span className="truncate">{t('makePage', { name: c.name })}</span>
        </button>
        {(pages.data?.pages ?? []).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => link(p.id)}
            className={row}
            data-testid="contact-page-option"
          >
            <PageIcon icon={p.icon} />
            <span className="truncate">{p.title || t('untitled')}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
