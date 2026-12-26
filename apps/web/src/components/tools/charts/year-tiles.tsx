'use client';

import { shiftDay } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useLocale } from 'next-intl';
import { useMemo, useState } from 'react';

const WEEKS = 53;
const SHADES = [0, 28, 50, 74, 100];

/** Jahr als Kacheln: eine Spalte je Woche, je kräftiger, desto mehr */
export function YearTiles({
  today,
  color,
  value,
  describe,
  less,
  more,
  testId,
}: {
  today: string;
  color: string;
  value: (day: string) => number;
  /** Text zum Tag, ohne das Datum */
  describe: (day: string) => string;
  /** Beschriftung der Farbstufen */
  less: string;
  more: string;
  testId: string;
}) {
  const locale = useLocale();
  const [picked, setPicked] = useState<string | null>(null);
  const shade = (level: number) =>
    level ? `color-mix(in srgb, ${color} ${SHADES[level]}%, var(--bg))` : 'var(--hover)';
  const cells = useMemo(() => {
    const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    const first = shiftDay(today, -(WEEKS - 1) * 7 - weekday);
    return Array.from({ length: WEEKS * 7 }, (_, i) => shiftDay(first, i));
  }, [today]);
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
  const full = (day: string) => `${long.format(new Date(day))}: ${describe(day)}`;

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
          data-testid={`${testId}-calendar`}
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
                aria-label={full(day)}
                onPointerEnter={() => setPicked(day)}
                onPointerDown={() => setPicked(day)}
                className={cn(
                  'aspect-square rounded-[3px] transition-[background-color] duration-300',
                  day > today && 'invisible',
                  picked === day && 'outline outline-1 outline-fg',
                )}
                style={{ background: shade(level(v)) }}
                data-testid={day === today ? `${testId}-today` : undefined}
                data-value={v}
              />,
            ];
          })}
        </div>
      </div>
      <div className="mt-3 flex min-h-5 flex-wrap items-center justify-between gap-2 text-[12px] text-fg-muted">
        <span>{full(picked ?? today)}</span>
        <span className="flex items-center gap-1" aria-hidden>
          {less}
          {SHADES.map((_, i) => (
            <span key={i} className="size-3 rounded-[3px]" style={{ background: shade(i) }} />
          ))}
          {more}
        </span>
      </div>
    </div>
  );
}
