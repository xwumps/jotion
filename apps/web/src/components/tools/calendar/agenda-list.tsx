'use client';

import type { TimetableDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { CalendarHeart, Check, School } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { RefObject } from 'react';
import { isBar, lastDay } from '@/lib/calendar';
import { mergeLessons, minuteOf, schoolHours } from '@/lib/timetable';
import { PageIcon } from '../../page/page-icon';
import { clock, colorVars, isBreakBlock, useNow, useSchoolFormat } from '../../school/use-school';
import type { Entry } from './entries';
import type { OpenEntry } from './entry-chip';

/** Liste: die nächsten Tage untereinander, nur Tage mit Einträgen */
export function AgendaList({
  days,
  today,
  entries,
  plans,
  scroller,
  loading,
  onOpen,
  onToggle,
  onPickDay,
}: {
  days: string[];
  today: string;
  entries: Entry[];
  plans: TimetableDto[];
  scroller: RefObject<HTMLDivElement | null>;
  loading: boolean;
  onOpen: OpenEntry;
  onToggle: (entry: Entry) => void;
  onPickDay: (day: string) => void;
}) {
  const t = useTranslations('calendarTool');
  const fmt = useSchoolFormat();
  const nowMinute = minuteOf(useNow().toISOString());
  const list = days
    .map((day) => ({
      day,
      hours: plans.flatMap(
        (p) =>
          schoolHours(mergeLessons(p.lessons.filter((l) => l.day === day)), isBreakBlock) ?? [],
      )[0],
      entries: entries
        .filter((e) => e.day <= day && lastDay(e) >= day)
        .sort(
          (a, b) =>
            Number(!isBar(a)) - Number(!isBar(b)) || a.date.start.localeCompare(b.date.start),
        ),
    }))
    .filter((d) => d.entries.length || d.hours);
  return (
    <div ref={scroller} className="h-full overflow-y-auto" data-testid="cal-list">
      <div className="mx-auto max-w-[760px] px-4 pb-24 pt-2 sm:px-8">
        {!list.length && !loading && (
          <div className="flex flex-col items-center px-6 pt-[16vh] text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-[var(--cb-blue)] text-[var(--c-blue)]">
              <CalendarHeart className="size-7" />
            </span>
            <p className="mt-4 text-[15px] font-medium">{t('emptyTitle')}</p>
            <p className="mt-1 max-w-[340px] text-[13px] text-fg-muted">{t('emptyHint')}</p>
          </div>
        )}
        {list.map(({ day, hours, entries }) => (
          <section
            key={day}
            className="grid grid-cols-[52px_minmax(0,1fr)] gap-3 border-b border-border/70 py-3 last:border-b-0 sm:grid-cols-[64px_minmax(0,1fr)]"
            data-testid="cal-list-day"
            data-day={day}
          >
            <button
              type="button"
              onClick={() => onPickDay(day)}
              className="sticky top-2 flex h-fit flex-col items-center rounded-xl py-1 hover:bg-hover"
              aria-label={fmt.day(day, { weekday: 'long', day: 'numeric', month: 'long' })}
            >
              <span
                className={cn(
                  'text-[11px] uppercase tracking-wide',
                  day === today ? 'font-semibold text-[var(--c-red)]' : 'text-fg-subtle',
                )}
              >
                {fmt.day(day, { weekday: 'short' })}
              </span>
              <span
                className={cn(
                  'mt-0.5 flex size-9 items-center justify-center rounded-full text-[19px] font-semibold tabular-nums',
                  day === today && 'bg-[var(--c-red)] text-white',
                )}
              >
                {Number(day.slice(8))}
              </span>
              <span className="mt-0.5 text-[11px] text-fg-subtle">
                {fmt.day(day, { month: 'short' })}
              </span>
            </button>
            <ul className="flex min-w-0 flex-col gap-1">
              {hours && (
                <li className="flex min-h-9 items-center gap-2 rounded-lg bg-bg-sidebar px-3 text-[13px] text-fg-muted">
                  <School className="size-4 shrink-0" aria-hidden />
                  {t('school', { from: clock(hours.start), to: clock(hours.end) })}
                </li>
              )}
              {entries.map((e) => {
                const { fg, bg } = colorVars(e.color);
                const bar = isBar(e);
                const ended =
                  !bar &&
                  day === today &&
                  e.date.end !== null &&
                  lastDay(e) === day &&
                  minuteOf(e.date.end) <= nowMinute;
                return (
                  <li
                    key={e.key}
                    className={cn(
                      'flex min-h-11 items-stretch overflow-hidden rounded-lg transition-[filter] hover:brightness-[0.98] dark:hover:brightness-110',
                      (ended || e.done) && 'opacity-60',
                    )}
                    style={{ background: bg }}
                  >
                    <span className="w-1 shrink-0" style={{ background: fg }} />
                    <button
                      type="button"
                      disabled={e.holiday}
                      onClick={(ev) => onOpen(e, ev.currentTarget.getBoundingClientRect())}
                      className="flex min-w-0 flex-1 items-center gap-3 px-3 py-1.5 text-left"
                      data-testid="cal-entry"
                      data-title={e.title}
                      data-day={e.day}
                    >
                      <span className="w-[76px] shrink-0 text-[12px] leading-4 text-fg-muted tabular-nums">
                        {bar || e.day < day ? (
                          t('allDay')
                        ) : (
                          <>
                            {clock(minuteOf(e.date.start))}
                            {e.date.end && ` – ${clock(minuteOf(e.date.end))}`}
                          </>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'flex items-center gap-1.5 text-[14px] font-medium',
                            e.done && 'line-through',
                          )}
                        >
                          {e.icon && <PageIcon icon={e.icon} className="shrink-0" />}
                          <span className="truncate">{e.title || t('untitled')}</span>
                        </span>
                        {e.source && (
                          <span className="block truncate text-[12px] text-fg-muted">
                            {e.source}
                          </span>
                        )}
                      </span>
                    </button>
                    {e.canCheck && (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={e.done}
                        aria-label={t('done', { title: e.title || t('untitled') })}
                        onClick={() => onToggle(e)}
                        className="flex w-11 shrink-0 items-center justify-center"
                      >
                        <span
                          className="flex size-5 items-center justify-center rounded-full border-[1.5px] transition-colors"
                          style={{ borderColor: fg, background: e.done ? fg : 'transparent' }}
                        >
                          {e.done && <Check className="size-3 text-white" strokeWidth={3} />}
                        </span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
