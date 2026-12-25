'use client';

import type { JournalDto } from '@jotion/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { SquarePen, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPatch, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { useOpenDay } from '@/lib/journal';
import { pickPage } from '@/lib/quick-search-store';
import { PageIcon } from '../page/page-icon';
import { Calendar, dayKey } from '../ui/date-picker';
import { IconButton } from '../ui/icon-button';
import { ToolPage } from './tool-page';

/** Tagesnotizen: Kalender mit Punkten, letzte Notizen, Vorlage für neue */
export function JournalView({ ws }: { ws: string }) {
  const t = useTranslations('journal');
  const tc = useTranslations('common');
  const locale = useLocale();
  const qc = useQueryClient();
  const openDay = useOpenDay(ws);
  // Datum erst im Browser: der Server kennt die Zeitzone des Nutzers nicht
  const [month, setMonth] = useState<string | null>(null);
  useEffect(() => setMonth(dayKey(new Date()).slice(0, 7)), []);
  const query = useQuery({
    queryKey: ['journal', ws, month],
    queryFn: () => apiGet<JournalDto>(`/workspaces/${ws}/journal?month=${month}`),
    enabled: !!month,
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
  const data = query.data;
  const marked = useMemo(() => new Set(data?.days), [data?.days]);

  const setTemplate = async (templatePageId: string | null) => {
    try {
      await apiPatch(`/workspaces/${ws}/journal`, { templatePageId });
      await qc.invalidateQueries({ queryKey: ['journal', ws] });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <ToolPage ws={ws} id="journal">
      <div className="flex flex-col gap-8 md:flex-row md:gap-12">
        <div className="mx-auto w-full max-w-[300px] shrink-0 md:mx-0">
          <button
            type="button"
            onClick={() => void openDay()}
            className="mb-4 flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-accent text-[14px] font-medium text-white hover:bg-accent-hover touch:h-11"
            data-testid="journal-today"
          >
            <SquarePen className="size-4" />
            {t('openToday')}
          </button>
          {month && (
            <Calendar
              value={null}
              marked={marked}
              onMonth={setMonth}
              onSelect={(day) => void openDay(day)}
            />
          )}
          <div className="mt-6 border-t border-border pt-4 text-[13px]">
            <div className="font-medium">{t('template')}</div>
            <p className="mt-0.5 leading-snug text-fg-subtle">{t('templateHint')}</p>
            {data?.template ? (
              <div className="mt-2 flex items-center gap-1">
                <Link
                  href={pageHref(ws, data.template.id)}
                  className="flex h-7 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-[14px] hover:bg-hover"
                  data-testid="journal-template"
                >
                  <PageIcon icon={data.template.icon} size={16} />
                  <span className="truncate">{data.template.title || tc('untitled')}</span>
                </Link>
                <IconButton
                  aria-label={t('templateRemove')}
                  onClick={() => void setTemplate(null)}
                  data-testid="journal-template-remove"
                >
                  <X />
                </IconButton>
              </div>
            ) : (
              <button
                type="button"
                disabled={!data}
                onClick={() => void pickPage().then((id) => (id ? setTemplate(id) : undefined))}
                className="mt-2 h-7 rounded-md border border-border px-2.5 hover:bg-hover touch:h-9"
                data-testid="journal-template-pick"
              >
                {t('templatePick')}
              </button>
            )}
          </div>
        </div>

        <section className="min-w-0 flex-1">
          <h2 className="mb-2 text-[13px] font-medium text-fg-subtle">{t('recent')}</h2>
          {query.isError && (
            <p className="text-[14px] text-fg-muted">{errorMessage(query.error)}</p>
          )}
          {data && !data.recent.length && (
            <p className="text-[14px] text-fg-muted" data-testid="journal-empty">
              {t('empty')}
            </p>
          )}
          <ul className="-mx-2 flex flex-col">
            {data?.recent.map((n) => (
              <li key={n.pageId}>
                <Link
                  href={pageHref(ws, n.pageId)}
                  className="flex gap-3.5 rounded-lg px-2 py-2.5 hover:bg-hover"
                  data-testid="journal-note"
                >
                  <span className="flex w-10 shrink-0 flex-col items-center pt-0.5 leading-none">
                    <span className="text-[11px] uppercase text-fg-subtle">
                      {part(n.date, locale, { month: 'short' })}
                    </span>
                    <span className="mt-1 text-[20px] font-semibold tabular-nums">
                      {Number(n.date.slice(8))}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[14px] font-medium">
                      {n.icon && <PageIcon icon={n.icon} size={16} />}
                      <span className="truncate">{n.title || tc('untitled')}</span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-fg-muted">
                      {n.excerpt || t('noText')}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </ToolPage>
  );
}

const part = (day: string, locale: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(locale, options).replace('.', '');
