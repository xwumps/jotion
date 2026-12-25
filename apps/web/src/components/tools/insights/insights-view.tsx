'use client';

import {
  ACTIVITY_METRICS,
  activityStreak,
  activityTotals,
  badges,
  dayXp,
  levelOf,
  shiftDay,
  type ActivityMetric,
  type InsightsDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  CheckCheck,
  FilePen,
  Flame,
  GalleryVerticalEnd,
  ListChecks,
  Lock,
  MoreHorizontal,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { pageHref } from '@/lib/format';
import { PageIcon } from '../../page/page-icon';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../ui/menu';
import { Bars } from '../charts/bars';
import { ToolPage } from '../tool-page';
import { ActivityCalendar } from './activity-calendar';
import { BadgeGrid } from './badge-grid';
import { ReviewCard } from './review-card';
import { card, useInsights, useShowLevels, VIOLET } from './use-insights';

const ICONS: Record<ActivityMetric, LucideIcon> = {
  pages: FilePen,
  cards: GalleryVerticalEnd,
  focus: Timer,
  habits: ListChecks,
  tasks: CheckCheck,
};

/** Rückblick: das eigene Jahr in Zahlen, nur für die angemeldete Person */
export function InsightsView({ ws }: { ws: string }) {
  const t = useTranslations('insights');
  const { data } = useInsights();
  const levels = useShowLevels();
  return (
    <ToolPage
      ws={ws}
      id="insights"
      actions={
        data && (
          <Menu>
            <MenuTrigger asChild>
              <IconButton className="size-8" aria-label={t('options')} data-testid="insights-menu">
                <MoreHorizontal />
              </IconButton>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem
                onSelect={() => levels.mutate(!data.showLevels)}
                data-testid="insights-toggle-levels"
              >
                {t(data.showLevels ? 'hideLevels' : 'showLevels')}
              </MenuItem>
            </MenuContent>
          </Menu>
        )
      }
    >
      {data ? <Content ws={ws} data={data} /> : <div aria-busy="true" />}
    </ToolPage>
  );
}

function Content({ ws, data }: { ws: string; data: InsightsDto }) {
  const t = useTranslations('insights');
  const locale = useLocale();
  const [metric, setMetric] = useState<ActivityMetric | null>(null);
  const { days, today } = data;
  const year = activityTotals(days, shiftDay(today, -364), today);
  const streak = activityStreak(days, today);
  const list = badges(days, today, { early: data.early, journal: data.journal });
  const done = list.filter((b) => b.done).length;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[28px] font-semibold leading-tight tracking-tight">{t('title')}</h2>
          <p className="mt-1 flex items-center gap-1.5 text-[13px] text-fg-muted">
            <Lock className="size-3.5" />
            {t('private')}
          </p>
        </div>
        {data.showLevels && <Level xp={days.reduce((s, d) => s + dayXp(d), 0)} />}
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label={t('filter')}>
        {ACTIVITY_METRICS.map((m) => {
          const Icon = ICONS[m];
          const on = metric === m;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              onClick={() => setMetric(on ? null : m)}
              className={cn(
                'rounded-2xl p-3.5 text-left transition-colors last:max-sm:col-span-2',
                on
                  ? 'bg-[var(--c-purple)] text-white'
                  : 'bg-[color-mix(in_srgb,var(--c-purple)_7%,transparent)] hover:bg-[color-mix(in_srgb,var(--c-purple)_13%,transparent)]',
              )}
              data-testid={`insights-metric-${m}`}
            >
              <Icon className={cn('size-4', !on && 'text-[var(--c-purple)]')} aria-hidden />
              <span
                className="mt-3 block text-[26px] font-semibold leading-none tracking-tight"
                data-testid={`insights-total-${m}`}
              >
                {year[m].toLocaleString(locale)}
              </span>
              <span className={cn('mt-1.5 block text-[12px]', on ? 'opacity-90' : 'text-fg-muted')}>
                {t(`metrics.${m}`)}
              </span>
            </button>
          );
        })}
      </div>

      <section className={card}>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">
            {metric ? t(`metrics.${metric}`) : t('calendar')}
          </h2>
          <p
            className="flex items-center gap-1 text-[13px] text-fg-muted"
            data-testid="insights-streak"
          >
            <Flame className="size-4 text-[var(--c-orange)]" aria-hidden />
            {t('streak', { count: streak.current, best: streak.best })}
          </p>
        </div>
        <ActivityCalendar days={days} today={today} metric={metric} />
        <p className="mt-2 text-[12px] text-fg-subtle">{t('activeDays', { count: year.active })}</p>
      </section>

      <ReviewCard ws={ws} data={data} />

      <div className="grid gap-5 md:grid-cols-2">
        <Hours hours={data.hours} />
        <TopPages data={data} />
      </div>

      {data.showLevels && (
        <section className="mt-2">
          <h2 className="mb-3 text-[17px] font-semibold tracking-tight">
            {t('badgesTitle')}
            <span className="ml-2 text-[13px] font-normal text-fg-muted">
              {t('badgesDone', { done, total: list.length })}
            </span>
          </h2>
          <BadgeGrid badges={[...list].sort((a, b) => Number(b.done) - Number(a.done))} />
        </section>
      )}
    </div>
  );
}

const R = 25;
const LEN = 2 * Math.PI * R;
function Level({ xp }: { xp: number }) {
  const t = useTranslations('insights');
  const locale = useLocale();
  const { level, from, to, progress } = levelOf(xp);
  return (
    <div className="flex items-center gap-3" data-testid="insights-level" title={t('xpHint')}>
      <div className="relative size-[60px]">
        <svg viewBox="0 0 60 60" className="size-full -rotate-90" aria-hidden>
          <circle cx="30" cy="30" r={R} fill="none" strokeWidth="5" className="stroke-hover" />
          <circle
            cx="30"
            cy="30"
            r={R}
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            stroke={VIOLET}
            strokeDasharray={LEN}
            strokeDashoffset={LEN * (1 - progress)}
            className="transition-[stroke-dashoffset] duration-700"
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[20px] font-semibold">
          {level}
        </span>
      </div>
      <div className="text-[13px]">
        <p className="font-medium">{t('level', { level })}</p>
        <p className="tabular-nums text-fg-muted">
          {t('xp', {
            xp: (xp - from).toLocaleString(locale),
            next: (to - from).toLocaleString(locale),
          })}
        </p>
      </div>
    </div>
  );
}

/** Aktivste Zeit: die zwei aufeinanderfolgenden Stunden mit den meisten aktiven Tagen */
function Hours({ hours }: { hours: number[] }) {
  const t = useTranslations('insights');
  const pair = (h: number) => hours[h]! + hours[(h + 1) % 24]!;
  let best = 0;
  for (let h = 1; h < 24; h++) if (pair(h) > pair(best)) best = h;
  const any = hours.some(Boolean);
  return (
    <section className={card} data-testid="insights-hours">
      <h2 className="text-[15px] font-semibold">{t('hoursTitle')}</h2>
      <p className="mb-5 mt-1 text-[13px] text-fg-muted">
        {any ? t('hoursBest', { from: best, to: (best + 2) % 24 }) : t('hoursNone')}
      </p>
      <Bars
        bars={hours.map((value, h) => ({
          key: h,
          label: h % 6 === 0 ? String(h) : '',
          value,
          title: t('hoursBar', { from: h, to: (h + 1) % 24, count: value }),
        }))}
        color={VIOLET}
        height={120}
        highlight={(b) => b.key === best || b.key === (best + 1) % 24}
        label={t('hoursTitle')}
      />
    </section>
  );
}

function TopPages({ data }: { data: InsightsDto }) {
  const t = useTranslations('insights');
  const max = Math.max(1, ...data.topPages.map((p) => p.count));
  return (
    <section className={card} data-testid="insights-top">
      <h2 className="mb-2 text-[15px] font-semibold">{t('topTitle')}</h2>
      {!data.topPages.length && <p className="text-[13px] text-fg-muted">{t('topNone')}</p>}
      <ul className="-mx-1.5">
        {data.topPages.slice(0, 6).map((p) => (
          <li key={p.id}>
            <Link
              href={pageHref(p.workspaceId, p.id)}
              className="relative flex h-8 items-center gap-2 overflow-hidden rounded-md px-1.5 text-[14px] hover:bg-hover touch:h-10"
            >
              <span
                className="absolute inset-y-1 left-0 rounded-md bg-[color-mix(in_srgb,var(--c-purple)_10%,transparent)]"
                style={{ width: `${(p.count / max) * 100}%` }}
                aria-hidden
              />
              <span className="relative flex min-w-0 flex-1 items-center gap-2">
                <PageIcon icon={p.icon} size={18} />
                <span className="truncate">{p.title || t('untitled')}</span>
              </span>
              <span
                className="relative text-[12px] tabular-nums text-fg-muted"
                title={t('visits', { count: p.count })}
              >
                {p.count}×
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
