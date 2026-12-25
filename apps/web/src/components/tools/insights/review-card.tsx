'use client';

import {
  ACTIVITY_METRICS,
  comparePeriods,
  dayXp,
  isoWeek,
  nextPeriod,
  periodRange,
  shiftDay,
  type InsightPageDto,
  type InsightsDto,
  type ReviewPeriod,
} from '@jotion/shared';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, FilePlus2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { pageHref } from '@/lib/format';
import { PageIcon } from '../../page/page-icon';
import { IconButton } from '../../ui/icon-button';
import { Bars } from '../charts/bars';
import { Segmented } from '../charts/segmented';
import { card, useReview, useReviewPage, VIOLET } from './use-insights';

/** Woche oder Monat im Vergleich zur Zeit davor, mit den Seiten, an denen gearbeitet wurde */
export function ReviewCard({ ws, data }: { ws: string; data: InsightsDto }) {
  const t = useTranslations('insights');
  const locale = useLocale();
  const { today, days } = data;
  const [period, setPeriod] = useState<ReviewPeriod>('week');
  const [from, setFrom] = useState(() => periodRange('week', today).from);
  const review = useReview(period, from).data;
  const page = useReviewPage(ws);
  const { now, before, to, running } = comparePeriods(days, period, from, today);
  const format = (d: string, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' }).format(new Date(d));
  const byDay = new Map(days.map((d) => [d.day, d]));
  const range: string[] = [];
  for (let d = from; d <= to; d = shiftDay(d, 1)) range.push(d);
  const title =
    period === 'week'
      ? t('weekTitle', { week: isoWeek(from).week })
      : format(from, { month: 'long', year: 'numeric' });

  return (
    <section className={card} data-testid="insights-review">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold tracking-tight" data-testid="review-title">
            {title}
          </h2>
          <p className="text-[12px] text-fg-muted">
            {format(from, { day: 'numeric', month: 'short' })} -{' '}
            {format(to, { day: 'numeric', month: 'short', year: 'numeric' })}
          </p>
        </div>
        <div className="max-sm:order-1 max-sm:w-full">
          <Segmented
            value={period}
            options={[
              { value: 'week', label: t('week') },
              { value: 'month', label: t('month') },
            ]}
            onChange={(p) => {
              setPeriod(p);
              // Beim Wechsel im selben Zeitraum bleiben: laufende Woche heißt laufender Monat
              setFrom(periodRange(p, running ? today : from).from);
            }}
            label={t('period')}
            testId="review"
          />
        </div>
        <div className="flex">
          <IconButton
            className="size-8"
            aria-label={t('previous')}
            onClick={() => setFrom(nextPeriod(period, from, -1).from)}
            data-testid="review-prev"
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            className="size-8 disabled:opacity-30"
            aria-label={t('next')}
            disabled={to >= today}
            onClick={() => setFrom(nextPeriod(period, from, 1).from)}
            data-testid="review-next"
          >
            <ChevronRight />
          </IconButton>
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-6">
        {(['active', ...ACTIVITY_METRICS] as const).map((m) => {
          const diff = now[m] - before[m];
          return (
            <div key={m} className="flex flex-col-reverse justify-end" data-testid={`review-${m}`}>
              <dt className="text-[12px] leading-tight text-fg-muted">{t(`metrics.${m}`)}</dt>
              <dd>
                <span className="text-[22px] font-semibold tabular-nums tracking-tight">
                  {now[m].toLocaleString(locale)}
                </span>
                {diff !== 0 && (
                  <span
                    className="ml-1.5 inline-flex items-center text-[12px] tabular-nums text-fg-muted"
                    title={t('before', { count: before[m] })}
                  >
                    {diff > 0 ? (
                      <ArrowUp className="size-3 text-[var(--c-green)]" aria-label={t('up')} />
                    ) : (
                      <ArrowDown className="size-3" aria-label={t('down')} />
                    )}
                    {Math.abs(diff).toLocaleString(locale)}
                  </span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-3 text-[12px] text-fg-subtle">
        {t(running ? 'compareRunning' : 'compare', { period })}
      </p>

      <div className="mt-5">
        <Bars
          bars={range.map((d, i) => {
            const v = byDay.get(d);
            return {
              key: d,
              label:
                period === 'week'
                  ? format(d, { weekday: 'short' })
                  : i % 7 === 0
                    ? String(i + 1)
                    : '',
              value: v ? dayXp(v) : 0,
              title: `${format(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${
                v
                  ? ACTIVITY_METRICS.filter((m) => v[m])
                      .map((m) => t(`amount.${m}`, { count: v[m] }))
                      .join(', ')
                  : t('nothing')
              }`,
            };
          })}
          color={VIOLET}
          height={84}
          label={t('perDay')}
        />
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <Pages title={t('worked')} list={review?.worked} empty={t('workedNone')} hours />
        <Pages title={t('createdPages')} list={review?.created} empty={t('createdNone')} />
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <button
          type="button"
          disabled={page.isPending}
          onClick={() => page.mutate({ period, day: from })}
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--c-purple)] px-3 text-[14px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 touch:h-10"
          data-testid="review-page"
        >
          <FilePlus2 className="size-4" />
          {t('asPage')}
        </button>
        <span className="text-[12px] text-fg-muted">{t('asPageHint')}</span>
      </div>
    </section>
  );
}

function Pages({
  title,
  list,
  empty,
  hours,
}: {
  title: string;
  list: InsightPageDto[] | undefined;
  empty: string;
  hours?: boolean;
}) {
  const t = useTranslations('insights');
  return (
    <div className="min-w-0">
      <h3 className="text-[13px] font-medium text-fg-muted">{title}</h3>
      {list?.length === 0 && <p className="py-2 text-[13px] text-fg-subtle">{empty}</p>}
      <ul className="-mx-1.5 mt-1">
        {(list ?? []).map((p) => (
          <li key={p.id}>
            <Link
              href={pageHref(p.workspaceId, p.id)}
              className="flex h-8 items-center gap-2 rounded-md px-1.5 text-[14px] hover:bg-hover touch:h-10"
            >
              <PageIcon icon={p.icon} size={18} />
              <span className="min-w-0 flex-1 truncate">{p.title || t('untitled')}</span>
              {hours && p.count > 1 && (
                <span className="text-[12px] tabular-nums text-fg-subtle">
                  {t('hoursOn', { count: p.count })}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
