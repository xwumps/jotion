'use client';

import { cn } from '@jotion/ui';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { autoFocusSearch } from '@/lib/touch';

/** Tag als "YYYY-MM-DD" in lokaler Zeit */
export function dayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const parseDay = (day: string) => {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
};

/** Datum für das Eingabefeld, z. B. "4.12.2026" (de) oder "12/4/2026" (en). */
export function formatDayInput(day: string, locale: string): string {
  return parseDay(day).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  });
}

/** Getipptes Datum lesen: Reihenfolge wie im Gebietsschema, auch "2026-12-04". */
export function parseDayInput(text: string, locale: string): string | null {
  const s = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  let y: number, m: number, d: number;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else {
    const parts = s
      .split(/[./\-\s]+/)
      .filter(Boolean)
      .map(Number);
    if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return null;
    const order = new Intl.DateTimeFormat(locale)
      .formatToParts(new Date(2000, 10, 22))
      .filter((p) => p.type === 'day' || p.type === 'month')
      .map((p) => p.type);
    [d, m] = order[0] === 'month' ? [parts[1]!, parts[0]!] : [parts[0]!, parts[1]!];
    y = parts[2] ?? new Date().getFullYear();
    if (y < 100) y += 2000;
  }
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return dayKey(date);
}

/**
 * Monatskalender wie in Notion: Monat und Jahr, "Heute", Pfeile; heute als roter Kreis,
 * gewählter Tag blau, ein Zeitraum hell hinterlegt.
 */
export function Calendar({
  value,
  rangeEnd,
  onSelect,
  marked,
  onMonth,
  className,
}: {
  value: string | null;
  rangeEnd?: string | null;
  onSelect: (day: string) => void;
  /** Tage mit einem Punkt darunter (z. B. mit Tagesnotiz) */
  marked?: ReadonlySet<string>;
  /** Gezeigter Monat (YYYY-MM) hat gewechselt */
  onMonth?: (month: string) => void;
  className?: string;
}) {
  const locale = useLocale();
  const t = useTranslations('datePicker');
  const today = dayKey(new Date());
  const [month, setMonthState] = useState(() => (value ?? today).slice(0, 7));
  const setMonth = (m: string) => {
    setMonthState(m);
    onMonth?.(m);
  };
  // Getipptes Datum: Kalender springt in den Monat
  useEffect(() => {
    if (value) setMonthState(value.slice(0, 7));
  }, [value]);
  const first = parseDay(`${month}-01`);
  const weekStart = locale.startsWith('en') ? 0 : 1;
  const days = useMemo(() => {
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() - weekStart + 7) % 7));
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return dayKey(d);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, weekStart]);
  const weekdays = days
    .slice(0, 7)
    .map((d) => parseDay(d).toLocaleDateString(locale, { weekday: 'short' }).replace('.', ''));
  const shift = (n: number) => {
    const d = new Date(first);
    d.setMonth(d.getMonth() + n);
    setMonth(dayKey(d).slice(0, 7));
  };
  const lo = value && rangeEnd ? (value < rangeEnd ? value : rangeEnd) : null;
  const hi = value && rangeEnd ? (value < rangeEnd ? rangeEnd : value) : null;
  return (
    <div className={cn('select-none', className)} data-testid="calendar-picker">
      <div className="mb-1 flex items-center gap-1 px-1">
        <span className="flex-1 text-[14px] font-semibold" data-testid="calendar-picker-month">
          {first.toLocaleDateString(locale, { month: 'short', year: 'numeric' })}
        </span>
        <button
          type="button"
          onClick={() => setMonth(today.slice(0, 7))}
          className="h-7 rounded-md px-2 text-[13px] text-fg-muted hover:bg-hover"
        >
          {t('today')}
        </button>
        <button
          type="button"
          onClick={() => shift(-1)}
          aria-label={t('prev')}
          className="flex size-7 items-center justify-center rounded-full text-fg-muted hover:bg-hover"
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => shift(1)}
          aria-label={t('next')}
          className="flex size-7 items-center justify-center rounded-full text-fg-muted hover:bg-hover"
          data-testid="calendar-picker-next"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[12px] text-fg-subtle">
        {weekdays.map((w, i) => (
          <span key={i} className="flex h-7 items-center justify-center">
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[14px]">
        {days.map((d) => {
          const outside = d.slice(0, 7) !== month;
          const selected = d === value || d === rangeEnd;
          const inRange = lo && hi && d > lo && d < hi;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onSelect(d)}
              className={cn(
                'relative mx-auto flex size-8 items-center justify-center rounded-lg tabular-nums transition-colors',
                outside && !selected && 'text-fg-subtle',
                selected
                  ? 'bg-accent font-medium text-white'
                  : d === today
                    ? 'rounded-full bg-[var(--c-red)] font-medium text-white'
                    : inRange
                      ? 'bg-[color-mix(in_srgb,var(--accent)_14%,transparent)]'
                      : 'hover:bg-hover',
              )}
              aria-pressed={selected}
              aria-label={parseDay(d).toLocaleDateString(locale, { dateStyle: 'full' })}
              data-day={d}
            >
              {Number(d.slice(8))}
              {marked?.has(d) && (
                <span
                  className={cn(
                    'absolute bottom-[3px] size-1 rounded-full',
                    d === today || selected ? 'bg-white' : 'bg-accent',
                  )}
                  data-testid="calendar-mark"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Datumsfeld mit eigenem Kalender statt des Browser-Pickers. Wert als "YYYY-MM-DD" (oder "").
 */
export function DateField({
  value,
  onChange,
  placeholder,
  className,
  'aria-label': ariaLabel,
  ...rest
}: {
  value: string;
  onChange: (day: string) => void;
  placeholder?: string;
  className?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}) {
  const locale = useLocale();
  const t = useTranslations('datePicker');
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value ? formatDayInput(value, locale) : '');
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          className={cn(
            'inline-flex h-8 min-w-[120px] items-center gap-1.5 rounded-lg border border-border bg-bg px-2 text-left text-[14px] hover:bg-hover',
            !value && 'text-fg-subtle',
            className,
          )}
          {...rest}
        >
          <CalendarDays className="size-3.5 shrink-0 text-fg-subtle" />
          <span className="truncate">
            {value ? formatDayInput(value, locale) : (placeholder ?? t('pick'))}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[260px] p-2">
        <input
          autoFocus={autoFocusSearch()}
          value={shown}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const d = text !== null ? parseDayInput(text, locale) : null;
            if (d) onChange(d);
            setText(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            const d = text !== null ? parseDayInput(text, locale) : value || null;
            if (d) onChange(d);
            setText(null);
            setOpen(false);
          }}
          aria-label={ariaLabel}
          className="mb-2 h-8 w-full rounded-lg border border-border bg-bg px-2 text-[14px] outline-none focus:border-accent focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_18%,transparent)]"
        />
        <Calendar
          value={value || null}
          onSelect={(d) => {
            onChange(d);
            setText(null);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
