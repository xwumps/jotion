'use client';

import type { CalendarFeedsDto, CreatedCalendarFeedDto } from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Copy, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPost, errorMessage } from '@/lib/api-client';
import { relativeTime } from '@/lib/format';
import { Field, inputClass } from '../ui/field';
import { IconButton } from '../ui/icon-button';
import { Select } from '../ui/select';

/** Kalender-Abos: geheime Adressen, unter denen Kalender-Apps die Termine aus Jotion lesen */
export function CalendarFeeds({ ws }: { ws: string }) {
  const t = useTranslations('calendarFeeds');
  const locale = useLocale();
  const qc = useQueryClient();
  const root = useRef<HTMLElement>(null);
  // Aus dem Menü einer Datenbank: sie ist schon ausgewählt
  const preset = useSearchParams().get('calendar');
  const [databaseId, setDatabaseId] = useState(preset ?? '');
  const [name, setName] = useState('');
  const [created, setCreated] = useState<CreatedCalendarFeedDto | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  const key = ['calendar-feeds', ws];
  const url = `/workspaces/${ws}/calendar-feeds`;
  const list = useQuery({ queryKey: key, queryFn: () => apiGet<CalendarFeedsDto>(url) });
  const loaded = Boolean(list.data);
  useEffect(() => {
    if (preset && loaded) root.current?.scrollIntoView({ block: 'start' });
  }, [preset, loaded]);

  const databases = list.data?.databases ?? [];
  const title = (id: string | null) =>
    id ? databases.find((d) => d.id === id)?.title || t('untitled') : t('all');
  // Eine verknüpfte oder inzwischen gesperrte Datenbank steht nicht zur Wahl
  const chosen = databases.some((d) => d.id === databaseId) ? databaseId : '';

  const create = useMutation({
    mutationFn: () =>
      apiPost<CreatedCalendarFeedDto>(url, {
        name: name.trim() || title(chosen || null).slice(0, 100),
        databaseId: chosen || null,
      }),
    onSuccess: (f) => {
      setCreated(f);
      setName('');
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/calendar-feeds/${id}`),
    onSuccess: (_, id) => {
      toast.success(t('revoked'));
      if (created?.id === id) setCreated(null);
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => setRevoking(null),
  });

  return (
    <section
      ref={root}
      className="scroll-mt-4 border-t border-border py-6"
      data-testid="calendar-feeds"
    >
      <h2 className="text-[15px] font-semibold">{t('title')}</h2>
      <p className="mt-1 max-w-[560px] text-[13px] text-fg-muted">{t('intro')}</p>
      <form
        method="post"
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (loaded && !create.isPending) create.mutate();
        }}
      >
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[13px]">
          <span className="font-medium text-fg-muted">{t('what')}</span>
          <Select
            className={inputClass}
            value={chosen}
            onChange={(e) => setDatabaseId(e.target.value)}
            data-testid="calendar-feed-database"
          >
            <option value="">{t('all')}</option>
            {databases.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title || t('untitled')}
              </option>
            ))}
          </Select>
        </label>
        <div className="min-w-[160px] flex-1">
          <Field
            label={t('name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('namePlaceholder')}
            maxLength={100}
            data-testid="calendar-feed-name"
          />
        </div>
        <button
          type="submit"
          className="h-9 rounded-md bg-accent px-3 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
          disabled={!loaded || create.isPending}
          data-testid="calendar-feed-create"
        >
          {t('create')}
        </button>
      </form>

      {created && (
        <div
          className="mt-4 rounded-md border border-[var(--c-green)] bg-[var(--cb-green)] p-3 text-[13px]"
          role="status"
        >
          <p className="font-medium">{t('once')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              readOnly
              value={created.url}
              aria-label={t('address')}
              className={`${inputClass} min-w-[200px] flex-1 font-mono text-[12px]`}
              onFocus={(e) => e.currentTarget.select()}
              data-testid="calendar-feed-url"
            />
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard
                  .writeText(created.url)
                  .then(() => toast.success(t('copied')))
              }
              className="flex h-9 items-center gap-1 rounded-md border border-border bg-bg px-2.5 text-[13px] hover:bg-hover"
              data-testid="calendar-feed-copy"
            >
              <Copy className="size-3.5" />
              {t('copy')}
            </button>
            <a
              href={created.url.replace(/^https?:/, 'webcal:')}
              className="flex h-9 items-center gap-1 rounded-md border border-border bg-bg px-2.5 text-[13px] hover:bg-hover"
              data-testid="calendar-feed-open"
            >
              <CalendarDays className="size-3.5" />
              {t('open')}
            </a>
          </div>
          <p className="mt-2 text-fg-muted">{t('hint')}</p>
        </div>
      )}

      {Boolean(list.data?.feeds.length) && (
        <ul className="mt-4 flex flex-col divide-y divide-border rounded-md border border-border">
          {list.data!.feeds.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-3 px-3 py-2 text-[13px]"
              data-testid="calendar-feed"
              data-name={f.name}
            >
              <CalendarDays className="size-4 shrink-0 text-fg-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{f.name}</div>
                <div className="truncate text-[12px] text-fg-muted">
                  {title(f.databaseId)}
                  {' · '}
                  {f.lastUsedAt
                    ? t('lastUsed', { when: relativeTime(f.lastUsedAt, locale) })
                    : t('neverUsed')}
                </div>
              </div>
              {revoking === f.id ? (
                <button
                  type="button"
                  autoFocus
                  onBlur={() => setRevoking(null)}
                  onClick={() => remove.mutate(f.id)}
                  className="h-8 shrink-0 rounded-md px-2 font-medium text-[var(--c-red)] hover:bg-hover touch:h-10"
                  data-testid="calendar-feed-revoke-confirm"
                >
                  {t('confirm')}
                </button>
              ) : (
                <IconButton
                  aria-label={t('revoke', { name: f.name })}
                  title={t('revoke', { name: f.name })}
                  onClick={() => setRevoking(f.id)}
                  data-testid="calendar-feed-revoke"
                >
                  <Trash2 />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
