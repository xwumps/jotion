'use client';

import type { PlannerItemDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { CalendarDays } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCalendarPrefs } from '@/lib/calendar-prefs';
import { toolHref } from '@/lib/tools';
import { addDays, isWeekend } from '../database/views/dates';
import { calendarColors, calendarOf } from '../tools/calendar/entries';
import { useCalendarRange } from '../tools/calendar/use-calendar';

const DAYS = 7;
const MAX = 3;

/** Die nächsten sieben Tage aus dem Kalender; ein Tag führt zu seiner Tagesansicht */
export function HomeWeek({ ws, today }: { ws: string; today: string }) {
  const t = useTranslations('home');
  const untitled = useTranslations('common')('untitled');
  const locale = useLocale();
  const prefs = useCalendarPrefs(ws);
  const { data } = useCalendarRange(ws, today, addDays(today, DAYS - 1));
  if (!data) return null;
  const known = new Set(data.calendars.map((c) => c.id));
  const colorOf = calendarColors(data.calendars, prefs.colors);
  const items = data.items.filter((i) => !i.done && !prefs.hidden.includes(calendarOf(i, known)));
  if (!items.length) return null;
  const fmt = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(
      new Date(`${day}T12:00:00Z`),
    );
  const time = (i: PlannerItemDto, day: string) =>
    i.date.hasTime && i.day === day
      ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(
          new Date(i.date.start),
        )
      : null;

  return (
    <section className="mt-10" aria-labelledby="week-title" data-testid="home-week">
      <h2
        id="week-title"
        className="mb-3 flex items-center gap-1.5 text-[13px] font-medium text-fg-muted"
      >
        <CalendarDays className="size-3.5" />
        {t('week')}
      </h2>
      <div className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 lg:grid lg:grid-cols-7">
        {Array.from({ length: DAYS }, (_, n) => addDays(today, n)).map((day, n) => {
          const list = items.filter((i) => i.day <= day && i.endDay >= day);
          return (
            <Link
              key={day}
              href={`${toolHref(ws, 'calendar')}?day=${day}`}
              className={cn(
                'flex min-h-[132px] w-[136px] shrink-0 snap-start flex-col rounded-xl border p-2.5 transition-colors hover:bg-hover lg:w-auto',
                n === 0
                  ? 'border-accent/40 bg-[color-mix(in_srgb,var(--accent)_6%,transparent)]'
                  : 'border-border bg-bg-elevated',
              )}
              aria-label={`${fmt(day, { dateStyle: 'full' })}, ${t('entries', { count: list.length })}`}
              data-testid="home-week-day"
              data-day={day}
            >
              <span className="mb-1.5 flex items-baseline gap-1.5">
                <span
                  className={cn(
                    'text-[20px] font-semibold leading-none tabular-nums',
                    n === 0 && 'text-accent',
                    n > 0 && isWeekend(day) && 'text-fg-muted',
                  )}
                >
                  {fmt(day, { day: 'numeric' })}
                </span>
                <span className="text-[12px] text-fg-muted">
                  {n === 0 ? t('today') : fmt(day, { weekday: 'short' })}
                </span>
              </span>
              <span className="flex flex-col gap-1">
                {list.slice(0, list.length > MAX ? MAX - 1 : MAX).map((i) => (
                  <span
                    key={i.key}
                    className="truncate rounded-[5px] border-l-[3px] px-1.5 py-0.5 text-[12px] leading-[17px]"
                    style={{
                      borderColor: `var(--c-${colorOf(calendarOf(i, known))})`,
                      background: `color-mix(in srgb, var(--c-${colorOf(calendarOf(i, known))}) 11%, transparent)`,
                    }}
                  >
                    {time(i, day) && (
                      <span className="mr-1 tabular-nums text-fg-muted">{time(i, day)}</span>
                    )}
                    {i.title || untitled}
                  </span>
                ))}
                {list.length > MAX && (
                  <span className="px-1.5 text-[12px] text-fg-muted">
                    {t('more', { count: list.length - MAX + 1 })}
                  </span>
                )}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
