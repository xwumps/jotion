'use client';

import { cn } from '@jotion/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { hiddenPerDay, layoutBars } from '@/lib/calendar';
import { weekNumber } from '@/lib/planner';
import { isWeekend } from '../../database/views/dates';
import { useSchoolFormat } from '../../school/use-school';
import type { Entry } from './entries';
import { EntryBar, type OpenEntry } from './entry-chip';
import type { BeginDrag } from './use-calendar-drag';

const LINE = 21;
/** Platz für die Tageszahl */
const HEAD = 30;

/** Monat: Wochen als Zeilen, die sich den Platz teilen; was nicht passt, steht als "+3" darunter */
export function MonthGrid({
  days,
  month,
  today,
  entries,
  scroller,
  active,
  begin,
  onOpen,
  onPickDay,
}: {
  days: string[];
  /** Gezeigter Monat JJJJ-MM; Tage davor und danach sind blass */
  month: string;
  today: string;
  entries: Entry[];
  scroller: RefObject<HTMLDivElement | null>;
  active: string | null;
  begin: BeginDrag;
  onOpen: OpenEntry;
  onPickDay: (day: string) => void;
}) {
  const t = useTranslations('calendarTool');
  const fmt = useSchoolFormat();
  const first = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(120);
  useEffect(() => {
    const el = first.current;
    if (!el) return;
    const o = new ResizeObserver(() => setHeight(el.clientHeight));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const lines = Math.max(1, Math.floor((height - HEAD - 2) / LINE));
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  return (
    <div
      ref={scroller}
      className="flex h-full flex-col overflow-y-auto overscroll-contain"
      data-testid="cal-month-grid"
    >
      <div className="sticky top-0 z-20 grid shrink-0 grid-cols-7 border-b border-border bg-bg text-center text-[12px] text-fg-muted">
        {weeks[0]!.map((d) => (
          <span key={d} className="py-1.5">
            {fmt.day(d, { weekday: 'short' })}
          </span>
        ))}
      </div>
      {weeks.map((week, w) => {
        const bars = layoutBars(entries, week);
        const full = bars.some((b) => b.lane >= lines);
        const shown = full ? lines - 1 : lines;
        const hidden = hiddenPerDay(bars, 7, shown);
        return (
          <div
            key={week[0]}
            ref={w === 0 ? first : undefined}
            className="relative grid min-h-[84px] flex-1 grid-cols-7 border-b border-border last:border-b-0"
          >
            {week.map((d, i) => (
              <div
                key={d}
                data-cal-day={d}
                onPointerDown={(e) => begin(e, 'create', null)}
                className={cn(
                  'relative cursor-cell border-l border-border/60 first:border-l-0',
                  isWeekend(d) && 'bg-[color-mix(in_srgb,var(--fg)_2%,transparent)]',
                )}
                data-testid="cal-month-day"
              >
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onPickDay(d)}
                  aria-label={fmt.day(d, { weekday: 'long', day: 'numeric', month: 'long' })}
                  aria-current={d === today ? 'date' : undefined}
                  className={cn(
                    'absolute right-1 top-1 flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[13px] tabular-nums transition-colors hover:bg-hover max-sm:left-1/2 max-sm:right-auto max-sm:-translate-x-1/2',
                    d.slice(0, 7) !== month && 'text-fg-subtle',
                    d === today &&
                      'bg-[var(--c-red)] font-semibold text-white hover:brightness-110',
                  )}
                  data-testid="cal-month-number"
                >
                  {Number(d.slice(8))}
                </button>
                {i === 0 && (
                  <span className="absolute left-1.5 top-2 text-[10px] text-fg-subtle max-sm:hidden">
                    {t('week', { number: weekNumber(d) })}
                  </span>
                )}
                {hidden[i]! > 0 && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onPickDay(d)}
                    aria-label={t('more', { count: hidden[i]! })}
                    className="absolute inset-x-0.5 z-10 truncate rounded px-1.5 text-left text-[11px] font-medium text-fg-muted hover:bg-hover max-sm:px-0 max-sm:text-center"
                    style={{ top: HEAD + shown * LINE, height: LINE - 2 }}
                    data-testid="cal-more"
                  >
                    <span className="sm:hidden">+{hidden[i]}</span>
                    <span className="max-sm:hidden">{t('more', { count: hidden[i]! })}</span>
                  </button>
                )}
              </div>
            ))}
            <div className="pointer-events-none absolute inset-x-0" style={{ top: HEAD }}>
              {bars
                .filter((b) => b.lane < shown || active === b.key)
                .map((b) => (
                  <EntryBar
                    key={b.key}
                    entry={{ ...b, lane: Math.min(b.lane, lines - 1) }}
                    days={7}
                    height={LINE}
                    past={b.endDay < today}
                    dragging={active === b.key}
                    begin={begin}
                    onOpen={onOpen}
                  />
                ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
