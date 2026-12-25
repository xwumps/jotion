'use client';

import type { SchoolSubjectDto, TimetableDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Info,
  Palmtree,
  RefreshCw,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useRef, useState, type TouchEvent } from 'react';
import { relativeTime } from '@/lib/format';
import { holidayOn, mergeLessons, minuteOf, placeBlocks, type PlacedBlock } from '@/lib/timetable';
import { addDays, localDay, weekStart } from '../database/views/dates';
import { IconButton } from '../ui/icon-button';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { LessonDetails, StateBadge } from './lesson-details';
import {
  clock,
  colorVars,
  isBreakBlock,
  subjectMap,
  useNow,
  useSchoolFormat,
  useSchoolSync,
  useTimetable,
  useWidth,
} from './use-school';

/** Höhe einer Minute in Pixeln: eine 40-Minuten-Stunde hat Platz für Fach und Raum */
const PX = 1.08;
/** Schmaler als das: ein Tag statt der ganzen Woche */
const WEEK_MIN_WIDTH = 560;
const AXIS = 44;

/**
 * Stundenplan als Wochenraster mit Uhrzeiten; in schmalen Karten und auf dem Handy ein Tag mit
 * Wochentagen zum Umschalten. Zeigt von selbst die Woche mit dem nächsten Schultag (also nach den
 * Ferien weiter), Wischen oder die Pfeile blättern.
 */
export function Timetable({ ws, areaId }: { ws: string; areaId: string }) {
  const t = useTranslations('school');
  const locale = useLocale();
  const fmt = useSchoolFormat();
  const now = useNow();
  const today = localDay(now);
  const root = useRef<HTMLDivElement>(null);
  const width = useWidth(root);
  const narrow = width !== null && width < WEEK_MIN_WIDTH;

  const thisWeek = weekStart(today);
  const base = useTimetable(areaId, thisWeek, addDays(thisWeek, 6));
  const [picked, setPicked] = useState<string | null>(null);
  const anchor = picked ?? base.data?.nextSchoolDay ?? today;
  const from = weekStart(anchor);
  const week = useTimetable(base.data ? areaId : undefined, from, addDays(from, 6));
  const data = week.data;
  const sync = useSchoolSync(ws, data?.sync?.connectionId);

  // Samstag und Sonntag nur, wenn dort etwas stattfindet
  const days = useMemo(() => {
    const all = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    const used = new Set(data?.lessons.map((l) => l.day));
    return all.filter((d, i) => i < 5 || used.has(d));
  }, [from, data?.lessons]);
  const selected = days.includes(anchor) ? anchor : days[0]!;
  const shown = narrow ? [selected] : days;

  const step = (dir: 1 | -1) => {
    if (!narrow) return setPicked(addDays(from, 7 * dir));
    const i = days.indexOf(selected) + dir;
    if (days[i]) return setPicked(days[i]);
    setPicked(dir > 0 ? addDays(from, 7) : addDays(from, -3));
  };
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onTouchStart: (e: TouchEvent) => {
      const p = e.touches[0]!;
      touch.current = e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null;
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = touch.current;
      const p = e.changedTouches[0]!;
      touch.current = null;
      if (!s) return;
      const dx = p.clientX - s.x;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(p.clientY - s.y)) step(dx < 0 ? 1 : -1);
    },
  };

  const last = days[days.length - 1]!;
  const sameMonth = from.slice(0, 7) === last.slice(0, 7);
  const heading = `${fmt.day(from, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })}${
    sameMonth && locale.startsWith('de') ? '.' : ''
  } – ${fmt.day(last, { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return (
    <div ref={root} className="@container flex min-w-0 flex-col" data-testid="school-timetable">
      <div className="flex min-h-9 flex-wrap items-center gap-x-1 gap-y-0.5 pb-1.5">
        <h3 className="mr-auto text-[15px] font-semibold" data-testid="timetable-heading">
          {heading}
        </h3>
        {data?.sync && (
          <span className="flex items-center text-[12px] text-fg-subtle">
            {data.sync.lastSyncedAt && (
              <span className="hidden @[640px]:inline" title={t('syncedHint')}>
                {t('updated', { when: relativeTime(data.sync.lastSyncedAt, locale) })}
              </span>
            )}
            {data.sync.canSync && (
              <IconButton
                aria-label={t('syncNow')}
                title={t('syncNow')}
                onClick={() => sync.mutate(undefined)}
                disabled={sync.isPending}
                data-testid="timetable-sync"
              >
                <RefreshCw className={cn(sync.isPending && 'animate-spin')} />
              </IconButton>
            )}
          </span>
        )}
        <div className="flex items-center">
          <IconButton
            aria-label={narrow ? t('previousDay') : t('previousWeek')}
            onClick={() => step(-1)}
            data-testid="timetable-prev"
          >
            <ChevronLeft />
          </IconButton>
          <button
            type="button"
            onClick={() => setPicked(today)}
            className="h-7 rounded-md px-2 text-[13px] hover:bg-hover touch:h-9"
            data-testid="timetable-today"
          >
            {t('today')}
          </button>
          <IconButton
            aria-label={narrow ? t('nextDay') : t('nextWeek')}
            onClick={() => step(1)}
            data-testid="timetable-next"
          >
            <ChevronRight />
          </IconButton>
        </div>
      </div>
      {data?.sync?.error && (
        <p className="mb-2 rounded-md bg-[var(--cb-red)] px-2.5 py-1.5 text-[13px]" role="status">
          {t('syncError', { message: data.sync.error })}
        </p>
      )}
      {width === null || !data ? (
        <div className="h-60 animate-pulse rounded-lg bg-hover" aria-busy="true" />
      ) : (
        <div {...swipe} className={cn(week.isPlaceholderData && 'opacity-50')}>
          {narrow && (
            <DayTabs days={days} selected={selected} today={today} data={data} onPick={setPicked} />
          )}
          <Grid
            ws={ws}
            data={data}
            days={shown}
            today={today}
            nowMinute={minuteOf(now.toISOString())}
            dayWidth={(width - AXIS) / shown.length}
            header={!narrow}
            onJump={setPicked}
          />
        </div>
      )}
    </div>
  );
}

function DayTabs({
  days,
  selected,
  today,
  data,
  onPick,
}: {
  days: string[];
  selected: string;
  today: string;
  data: TimetableDto;
  onPick: (d: string) => void;
}) {
  const fmt = useSchoolFormat();
  return (
    <div className="mb-2 flex gap-1" role="tablist">
      {days.map((d) => {
        const changed = data.lessons.some(
          (l) => l.day === d && !['normal', 'note'].includes(l.state),
        );
        return (
          <button
            key={d}
            type="button"
            role="tab"
            aria-selected={d === selected}
            onClick={() => onPick(d)}
            className={cn(
              'relative flex h-12 flex-1 flex-col items-center justify-center rounded-lg text-[12px] leading-tight',
              d === selected ? 'bg-accent text-white' : 'text-fg-muted hover:bg-hover',
              d === today && d !== selected && 'font-semibold text-accent',
            )}
            data-testid="timetable-day-tab"
            data-day={d}
          >
            {fmt.day(d, { weekday: 'short' })}
            <span className="text-[15px] font-semibold">{Number(d.slice(8))}</span>
            {changed && (
              <span
                className={cn(
                  'absolute right-1.5 top-1.5 size-1.5 rounded-full',
                  d === selected ? 'bg-white' : 'bg-[var(--c-red)]',
                )}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

function Grid({
  ws,
  data,
  days,
  today,
  nowMinute,
  dayWidth,
  header,
  onJump,
}: {
  ws: string;
  data: TimetableDto;
  days: string[];
  today: string;
  nowMinute: number;
  dayWidth: number;
  header: boolean;
  onJump: (day: string) => void;
}) {
  const t = useTranslations('school');
  const fmt = useSchoolFormat();
  const subjects = useMemo(() => subjectMap(data.subjects), [data.subjects]);
  const byDay = useMemo(
    () => new Map(days.map((d) => [d, data.lessons.filter((l) => l.day === d)])),
    [days, data.lessons],
  );
  const lessons = days.flatMap((d) => byDay.get(d) ?? []);

  // Ganzer Zeitraum frei: statt eines leeren Rasters sagen, warum und wann es weitergeht
  if (!lessons.length) {
    const free = holidayOn(days[0]!, data.holidays) ?? holidayOn(days.at(-1)!, data.holidays);
    const beyond = data.lastDay !== null && days[0]! > data.lastDay;
    return (
      <div
        className="flex min-h-44 flex-col items-center justify-center gap-1.5 rounded-lg bg-bg-sidebar px-4 text-center"
        data-testid="timetable-empty"
      >
        {free && <Palmtree className="size-6 text-[var(--c-green)]" />}
        <p className="text-[15px] font-medium">
          {free ? fmt.holiday(free) : beyond ? t('beyondPlan') : t('noLessons')}
        </p>
        <p className="text-[13px] text-fg-muted">
          {free
            ? free.end > free.start
              ? t('holidayUntil', {
                  date: fmt.day(free.end, { weekday: 'long', day: 'numeric', month: 'long' }),
                })
              : null
            : beyond
              ? t('planUntil', {
                  date: fmt.day(data.lastDay!, { day: 'numeric', month: 'long' }),
                })
              : null}
        </p>
        {data.nextSchoolDay && !days.includes(data.nextSchoolDay) && (
          <button
            type="button"
            onClick={() => onJump(data.nextSchoolDay!)}
            className="mt-1 h-8 rounded-md border border-border px-3 text-[13px] hover:bg-hover touch:h-10"
            data-testid="timetable-jump"
          >
            {t('jumpNext', {
              date: fmt.day(data.nextSchoolDay, {
                weekday: 'short',
                day: 'numeric',
                month: 'numeric',
              }),
            })}
          </button>
        )}
      </div>
    );
  }

  const top = Math.min(...lessons.map((l) => minuteOf(l.start)));
  const bottom = Math.max(
    ...lessons.map((l) => minuteOf(l.start) + (Date.parse(l.end) - Date.parse(l.start)) / 60_000),
  );
  const y = (m: number) => (m - top) * PX;
  // Zeitachse: jede Stunde einmal, zu dicht aufeinanderfolgende ausgelassen
  const marks: { minute: number; period: number | null }[] = [];
  const starts = new Map<number, number | null>();
  for (const l of lessons) {
    const m = minuteOf(l.start);
    if (starts.get(m) == null) starts.set(m, l.period);
  }
  for (const [minute, period] of [...starts].sort((a, b) => a[0] - b[0]))
    if (!marks.length || (minute - marks.at(-1)!.minute) * PX >= 30) marks.push({ minute, period });

  return (
    <div className="flex" data-testid="timetable-grid">
      <div className="shrink-0" style={{ width: AXIS }}>
        {header && <div className="h-11" />}
        <div className="relative" style={{ height: y(bottom) }}>
          {marks.map((m) => (
            <div
              key={m.minute}
              className="absolute left-0 pr-2 text-[11px] leading-[13px] text-fg-subtle tabular-nums"
              style={{ top: y(m.minute) + 1 }}
            >
              {m.period !== null && (
                <span className="block text-[13px] font-semibold text-fg-muted">{m.period}</span>
              )}
              {clock(m.minute)}
            </div>
          ))}
        </div>
      </div>
      {days.map((d) => {
        const blocks = placeBlocks(mergeLessons(byDay.get(d) ?? []));
        const free = blocks.length ? undefined : holidayOn(d, data.holidays);
        return (
          <div key={d} className="min-w-0 flex-1" data-testid="timetable-day" data-day={d}>
            {header && (
              <div
                className={cn(
                  'flex h-11 flex-col items-center justify-center text-[12px] leading-tight',
                  d === today ? 'font-semibold text-accent' : 'text-fg-muted',
                )}
              >
                {fmt.day(d, { weekday: 'short' })}
                <span
                  className={cn(
                    'text-[14px] font-medium',
                    d === today ? 'rounded-full bg-accent px-1.5 text-white' : 'text-fg',
                  )}
                >
                  {Number(d.slice(8))}
                </span>
              </div>
            )}
            <div
              className={cn(
                'relative border-l border-border',
                d === today && 'bg-[color-mix(in_srgb,var(--accent)_5%,transparent)]',
              )}
              style={{ height: y(bottom) }}
            >
              {marks.map((m) => (
                <div
                  key={m.minute}
                  className="pointer-events-none absolute inset-x-0 border-t border-border/60"
                  style={{ top: y(m.minute) }}
                />
              ))}
              {free && (
                <div className="absolute inset-1 flex flex-col items-center justify-center gap-1 rounded-md bg-[var(--cb-green)] p-1 text-center text-[12px] text-fg-muted">
                  <Palmtree className="size-4" />
                  {fmt.holiday(free)}
                </div>
              )}
              {blocks.map((b) => (
                <Block
                  key={b.id}
                  ws={ws}
                  data={data}
                  block={b}
                  subject={b.subjectId ? subjects.get(b.subjectId) : undefined}
                  top={y(b.start)}
                  height={(b.end - b.start) * PX}
                  pixels={(dayWidth * b.width) / 100}
                  past={(d < today && d >= weekStart(today)) || (d === today && b.end <= nowMinute)}
                />
              ))}
              {d === today && nowMinute >= top && nowMinute <= bottom && (
                <div
                  className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-[var(--c-red)]"
                  style={{ top: y(nowMinute) }}
                  data-testid="timetable-now"
                >
                  <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-[var(--c-red)]" />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Stunde als Kästchen, ein Klick zeigt alles dazu */
export function Block({
  ws,
  data,
  block: b,
  subject,
  top,
  height,
  pixels,
  past,
}: {
  ws: string;
  data: TimetableDto;
  block: PlacedBlock;
  subject: SchoolSubjectDto | undefined;
  top: number;
  height: number;
  pixels: number;
  past: boolean;
}) {
  const t = useTranslations('school');
  const [open, setOpen] = useState(false);
  const first = b.lessons[0]!;
  const cancelled = b.state === 'cancelled';
  const pause = isBreakBlock(b);
  const color = colorVars(subject?.color);
  const homework = b.lessons.flatMap((l) => l.homework).filter((h) => !h.done);
  const slim = pixels < 70;
  const short = subject?.short ?? b.title;
  const label = pixels < 118 && b.title.length > 11 ? short : b.title;
  const compact = height <= 52;
  const marked = !['normal', 'note'].includes(b.state);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'absolute flex flex-col overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-left text-[12px] leading-[15px] transition-[filter,opacity] hover:brightness-95 dark:hover:brightness-125',
            cancelled && 'text-fg-subtle',
            pause && 'text-fg-muted',
            past && 'saturate-50 [&>*]:opacity-60',
            open && 'ring-2 ring-accent',
          )}
          style={{
            top: top + 1,
            height: height - 2,
            left: `calc(${b.left}% + 2px)`,
            width: `calc(${b.width}% - 4px)`,
            borderLeftColor: cancelled ? 'var(--c-red)' : pause ? 'var(--border)' : color.fg,
            background: cancelled
              ? 'repeating-linear-gradient(135deg, var(--bg-sidebar) 0 6px, var(--hover) 6px 12px)'
              : pause
                ? 'var(--bg-sidebar)'
                : color.bg,
          }}
          title={`${b.title}, ${clock(b.start)} – ${clock(b.end)}`}
          aria-label={[
            b.title,
            `${clock(b.start)} – ${clock(b.end)}`,
            first.room,
            b.state !== 'normal' ? t(`state.${b.state}`) : '',
          ]
            .filter(Boolean)
            .join(', ')}
          data-testid="timetable-lesson"
          data-state-lesson={b.state}
        >
          <span
            className={cn(
              'w-full shrink-0 font-semibold',
              cancelled && 'line-through',
              height > 60 && !slim ? 'line-clamp-2 hyphens-auto' : 'truncate',
            )}
          >
            {slim ? short : label}
          </span>
          {!slim && (
            <span className="flex w-full min-w-0 shrink-0 items-center gap-1 text-[11px]">
              {/* Einzelstunde: das Schild teilt sich die Zeile mit dem Raum */}
              {compact && marked && <StateBadge state={b.state} />}
              <span className="truncate opacity-80">
                {[first.room, first.teacher].filter(Boolean).join(' · ')}
              </span>
            </span>
          )}
          {!compact && marked && !slim && <StateBadge state={b.state} className="mt-0.5" />}
          {height > (marked ? 90 : 70) && (first.substitution || first.info) && !slim && (
            <span className="mt-0.5 line-clamp-2 text-[11px] italic opacity-80">
              {first.substitution || first.info}
            </span>
          )}
          <span className="absolute bottom-0.5 right-1 flex items-center gap-0.5 text-[10px] font-semibold">
            {b.state === 'note' && height <= 70 && <Info className="size-3 opacity-70" />}
            {(b.state === 'exam' || b.lessons.some((l) => l.exams.length > 0)) && slim && (
              <ClipboardCheck className="size-3 text-[var(--c-red)]" />
            )}
            {homework.length > 0 && (
              <span
                className="flex items-center gap-0.5 rounded bg-bg/70 px-0.5"
                data-testid="timetable-homework-mark"
              >
                <BookOpen className="size-3" />
                {homework.length}
              </span>
            )}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px] p-0" side="right" align="start">
        <LessonDetails
          ws={ws}
          data={data}
          block={b}
          subject={subject}
          onClose={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
