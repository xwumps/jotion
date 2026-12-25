'use client';

import type { TimetableDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, type CSSProperties, type RefObject } from 'react';
import { isBar, lastDay, layoutBars, segment } from '@/lib/calendar';
import { mergeLessons, minuteOf, placeBlocks, type LessonBlock } from '@/lib/timetable';
import { isWeekend } from '../../database/views/dates';
import { Block } from '../../school/timetable';
import { clock, subjectMap, useNow, useSchoolFormat, useWidth } from '../../school/use-school';
import type { Entry } from './entries';
import { EntryBar, EntryBlock, type OpenEntry } from './entry-chip';
import type { BeginDrag } from './use-calendar-drag';

/** Höhe einer Stunde in Pixeln */
const HOUR = 52;
const BAR = 22;
const y = (minute: number) => (minute / 60) * HOUR;

interface Slot {
  key: string;
  start: number;
  end: number;
  state?: LessonBlock['state'];
  entry?: Entry;
  lesson?: { block: LessonBlock; plan: TimetableDto };
}

/** Woche und Tag: ganztägige Zeile oben, darunter die Stunden mit nebeneinander liegenden Einträgen */
export function TimeGrid({
  ws,
  days,
  today,
  entries,
  plans,
  scroller,
  active,
  begin,
  onOpen,
  onPickDay,
}: {
  ws: string;
  days: string[];
  today: string;
  entries: Entry[];
  plans: TimetableDto[];
  scroller: RefObject<HTMLDivElement | null>;
  /** Eintrag, der gerade gezogen wird */
  active: string | null;
  begin: BeginDrag;
  onOpen: OpenEntry;
  onPickDay: (day: string) => void;
}) {
  const t = useTranslations('calendarTool');
  const fmt = useSchoolFormat();
  const now = useNow();
  const nowMinute = minuteOf(now.toISOString());
  const columns = useRef<HTMLDivElement>(null);
  const width = (useWidth(columns) ?? 700) / days.length;
  const bars = layoutBars(entries.filter(isBar), days);
  const lanes = Math.max(0, ...bars.map((b) => b.lane + 1));

  // Beim Öffnen zur aktuellen Zeit, sonst zum Morgen rollen; danach bleibt die Lage beim Blättern
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const first = days.includes(today) ? Math.min(nowMinute - 90, 16 * 60) : 7 * 60;
    el.scrollTop = y(Math.max(0, first));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lessons = useMemo(
    () =>
      plans.flatMap((plan) =>
        mergeLessons(plan.lessons).map((block): Slot & { day: string } => ({
          key: block.id,
          day: block.day,
          start: block.start,
          end: block.end,
          state: block.state,
          lesson: { block, plan },
        })),
      ),
    [plans],
  );
  const template: CSSProperties = {
    gridTemplateColumns: `var(--cal-axis) repeat(${days.length}, minmax(0, 1fr))`,
  };
  return (
    <div
      ref={scroller}
      className="h-full overflow-y-auto overscroll-contain [--cal-axis:44px] sm:[--cal-axis:56px]"
      data-testid="cal-time-grid"
    >
      <div className="sticky top-0 z-30 border-b border-border bg-bg">
        {days.length > 1 && (
          <div className="grid" style={template}>
            <span />
            {days.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onPickDay(d)}
                aria-label={fmt.day(d, { weekday: 'long', day: 'numeric', month: 'long' })}
                aria-current={d === today ? 'date' : undefined}
                data-cal-day={d}
                className="group flex items-center justify-center gap-1.5 py-1.5 text-[12px] text-fg-muted max-lg:flex-col max-lg:gap-0"
                data-testid="cal-head"
              >
                <span className={cn(d === today && 'font-medium text-[var(--c-red)]')}>
                  {fmt.day(d, { weekday: 'short' })}
                </span>
                <span
                  className={cn(
                    'flex size-7 items-center justify-center rounded-full text-[15px] font-medium tabular-nums text-fg transition-colors',
                    d === today ? 'bg-[var(--c-red)] !text-white' : 'group-hover:bg-hover',
                    d < today && 'text-fg-subtle',
                  )}
                >
                  {Number(d.slice(8))}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="grid" style={template}>
          <span className="overflow-hidden pr-1.5 pt-1.5 text-right text-[10px] leading-tight text-fg-subtle max-sm:pr-0 max-sm:text-[9px]">
            {t('allDay')}
          </span>
          <div
            className="relative col-start-2 max-h-[30vh] overflow-y-auto [scrollbar-width:none]"
            style={{ gridColumnEnd: -1 }}
            data-testid="cal-all-day"
          >
            <div className="relative flex" style={{ height: lanes * BAR + 10 }}>
              {days.map((d) => (
                <div
                  key={d}
                  data-cal-day={d}
                  onPointerDown={(e) => begin(e, 'create', null)}
                  className="flex-1 border-l border-border/60"
                />
              ))}
              <div className="pointer-events-none absolute inset-x-0 top-0.5">
                {bars.map((b) => (
                  <EntryBar
                    key={b.key}
                    entry={b}
                    days={days.length}
                    height={BAR}
                    past={b.endDay < today}
                    dragging={active === b.key}
                    begin={begin}
                    onOpen={onOpen}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="relative grid" style={{ ...template, height: 24 * HOUR }}>
        <div className="relative" aria-hidden>
          {Array.from({ length: 23 }, (_, i) => (i + 1) * 60).map((m) => (
            <span
              key={m}
              className={cn(
                'absolute right-2 -translate-y-1/2 text-[11px] text-fg-subtle tabular-nums',
                // Die aktuelle Uhrzeit braucht den Platz
                days.includes(today) && Math.abs(m - nowMinute) < 14 && 'opacity-0',
              )}
              style={{ top: y(m) }}
            >
              {clock(m)}
            </span>
          ))}
          {days.includes(today) && (
            <span
              className="absolute right-1.5 z-10 -translate-y-1/2 text-[11px] font-semibold text-[var(--c-red)] tabular-nums"
              style={{ top: y(nowMinute) }}
            >
              {clock(nowMinute)}
            </span>
          )}
        </div>
        <div
          ref={columns}
          className="relative col-start-2 flex"
          style={{
            gridColumnEnd: -1,
            backgroundImage: 'linear-gradient(to bottom, var(--border) 1px, transparent 1px)',
            backgroundSize: `100% ${HOUR}px`,
          }}
        >
          {days.map((d) => {
            const slots: Slot[] = [
              ...lessons.filter((l) => l.day === d),
              ...entries.flatMap((entry) => {
                const part = isBar(entry) ? null : segment(entry, d);
                return part ? [{ key: entry.key, entry, ...part }] : [];
              }),
            ];
            const past = (end: number) => d < today || (d === today && end <= nowMinute);
            return (
              <div
                key={d}
                data-cal-time={d}
                onPointerDown={(e) => begin(e, 'create', null)}
                className={cn(
                  'relative flex-1 cursor-cell border-l border-border/60',
                  isWeekend(d) &&
                    days.length > 1 &&
                    'bg-[color-mix(in_srgb,var(--fg)_2%,transparent)]',
                )}
              >
                {placeBlocks(slots).map((b) =>
                  b.lesson ? (
                    <div key={b.key} onPointerDown={(e) => e.stopPropagation()}>
                      <Block
                        ws={ws}
                        data={b.lesson.plan}
                        block={{ ...b.lesson.block, left: b.left, width: b.width }}
                        subject={subjectMap(b.lesson.plan.subjects).get(
                          b.lesson.block.subjectId ?? '',
                        )}
                        top={y(b.start)}
                        height={y(b.end - b.start)}
                        pixels={(width * b.width) / 100}
                        past={past(b.end)}
                      />
                    </div>
                  ) : (
                    <EntryBlock
                      key={b.key}
                      entry={b.entry!}
                      start={b.start}
                      end={b.end}
                      height={y(b.end - b.start) - 2}
                      pixels={(width * b.width) / 100}
                      past={past(b.end)}
                      dragging={active === b.key}
                      resizable={lastDay(b.entry!) === d}
                      begin={begin}
                      onOpen={onOpen}
                      style={{
                        top: y(b.start) + 1,
                        height: y(b.end - b.start) - 2,
                        left: `calc(${b.left}% + 1px)`,
                        width: `calc(${b.width}% - ${b.left + b.width > 99 ? 6 : 2}px)`,
                      }}
                    />
                  ),
                )}
                {d === today && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-20 h-0.5 -translate-y-1/2 bg-[var(--c-red)]"
                    style={{ top: y(nowMinute) }}
                    data-testid="cal-now"
                  >
                    <span className="absolute -left-[5px] -top-1 size-2.5 rounded-full bg-[var(--c-red)] shadow-[0_0_0_2px_var(--bg)]" />
                  </div>
                )}
              </div>
            );
          })}
          {days.includes(today) && days.length > 1 && (
            <div
              className="pointer-events-none absolute inset-x-0 z-10 h-px -translate-y-1/2 bg-[var(--c-red)] opacity-30"
              style={{ top: y(nowMinute) }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
