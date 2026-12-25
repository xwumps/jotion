'use client';

import {
  ACTIVITY_METRICS,
  dayXp,
  shiftDay,
  type ActivityDay,
  type ActivityMetric,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { VIOLET } from './use-insights';

const WEEKS = 53;
const SHADES = [0, 28, 50, 74, 100];
const shade = (level: number) =>
  level ? `color-mix(in srgb, ${VIOLET} ${SHADES[level]}%, var(--bg))` : 'var(--hover)';

/** Jahr als Kacheln: eine Spalte je Woche, je kräftiger, desto mehr */
export function ActivityCalendar({
  days,
  today,
  metric,
}: {
  days: ActivityDay[];
  today: string;
  /** Nur diese Zahl; null: alles zusammen */
  metric: ActivityMetric | null;
}) {
  const t = useTranslations('insights');
  const locale = useLocale();
  const [picked, setPicked] = useState<string | null>(null);
  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  const cells = useMemo(() => {
    const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    const first = shiftDay(today, -(WEEKS - 1) * 7 - weekday);
    return Array.from({ length: WEEKS * 7 }, (_, i) => shiftDay(first, i));
  }, [today]);
  const value = (day: string) => {
    const d = byDay.get(day);
    return d ? (metric ? d[metric] : dayXp(d)) : 0;
  };
  // Stufen nach Vierteln der eigenen Werte: ein Ausreißer macht den Rest nicht blass
  const sorted = cells
    .map(value)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  const level = (v: number) =>
    v
      ? 1 + [0.25, 0.5, 0.75].filter((q) => v > sorted[Math.floor(q * (sorted.length - 1))]!).length
      : 0;
  const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  const long = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
  const describe = (day: string) => {
    const d = byDay.get(day);
    const parts = d
      ? ACTIVITY_METRICS.filter((m) => d[m]).map((m) => t(`amount.${m}`, { count: d[m] }))
      : [];
    return `${long.format(new Date(day))}: ${parts.join(', ') || t('nothing')}`;
  };

  return (
    <div>
      {/* Von rechts nach links gerollt: Auf dem Handy ist heute gleich zu sehen */}
      <div className="flex flex-row-reverse overflow-x-auto pb-1">
        <div
          className="grid min-w-[640px] flex-1 grid-flow-col gap-[3px]"
          style={{
            gridTemplateRows: 'auto repeat(7, auto)',
            gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))`,
          }}
          onPointerLeave={() => setPicked(null)}
          data-testid="insights-calendar"
        >
          {cells.map((day, i) => {
            const v = value(day);
            return [
              i % 7 === 0 && (
                <span
                  key={`m${day}`}
                  className="h-4 w-0 whitespace-nowrap text-[11px] leading-none text-fg-subtle"
                  aria-hidden
                >
                  {/* Monat über der Woche mit seinem ersten Tag */}
                  {i < (WEEKS - 2) * 7 && Number(shiftDay(day, 6).slice(8)) <= 7
                    ? month.format(new Date(shiftDay(day, 6)))
                    : ''}
                </span>
              ),
              <span
                key={day}
                role="img"
                aria-label={describe(day)}
                onPointerEnter={() => setPicked(day)}
                onPointerDown={() => setPicked(day)}
                className={cn(
                  'aspect-square rounded-[3px] transition-[background-color] duration-300',
                  day > today && 'invisible',
                  picked === day && 'outline outline-1 outline-fg',
                )}
                style={{ background: shade(level(v)) }}
                data-testid={day === today ? 'insights-today' : undefined}
                data-value={v}
              />,
            ];
          })}
        </div>
      </div>
      <div className="mt-3 flex min-h-5 flex-wrap items-center justify-between gap-2 text-[12px] text-fg-muted">
        <span>{describe(picked ?? today)}</span>
        <span className="flex items-center gap-1" aria-hidden>
          {t('less')}
          {SHADES.map((_, i) => (
            <span key={i} className="size-3 rounded-[3px]" style={{ background: shade(i) }} />
          ))}
          {t('more')}
        </span>
      </div>
    </div>
  );
}
