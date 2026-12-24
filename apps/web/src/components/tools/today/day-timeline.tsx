'use client';

import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { PlannerItemDto, TimetableDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { minutesOn } from '@/lib/planner';
import { mergeLessons, minuteOf, placeBlocks, type LessonBlock } from '@/lib/timetable';
import { Block } from '../../school/timetable';
import { clock, subjectMap, useNow, useWidth } from '../../school/use-school';

/** Höhe einer Minute in Pixeln */
export const PX = 0.95;
const AXIS = 48;
/** Üblicher Tag; frühere und spätere Termine erweitern ihn */
const DAY_FROM = 7 * 60;
const DAY_TO = 22 * 60;

interface Entry {
  key: string;
  start: number;
  end: number;
  state?: LessonBlock['state'];
  item?: PlannerItemDto;
  lesson?: { block: LessonBlock; data: TimetableDto };
}

/**
 * Zeitleiste eines Tages: Schulstunden und Einträge mit Uhrzeit. Aufgaben aus der Liste lassen
 * sich hierher ziehen und bekommen so eine Uhrzeit.
 */
export function DayTimeline({
  ws,
  day,
  today,
  items,
  school,
  axisRef,
  preview,
  onOpen,
}: {
  ws: string;
  day: string;
  today: string;
  items: PlannerItemDto[];
  school: { areaId: string; data: TimetableDto }[];
  /** Beginn der Leiste: daraus wird beim Ziehen die Uhrzeit berechnet */
  axisRef: RefObject<{ el: HTMLElement; from: number; to: number } | null>;
  /** Wohin gerade gezogen wird (Minuten) */
  preview: { start: number; end: number; title: string } | null;
  onOpen: (item: PlannerItemDto) => void;
}) {
  const t = useTranslations('today');
  const now = useNow();
  const nowMinute = minuteOf(now.toISOString());
  const scroller = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const width = useWidth(column) ?? 300;
  const { setNodeRef, isOver } = useDroppable({ id: 'timeline' });

  const entries: Entry[] = [
    ...school.flatMap(({ data }) =>
      mergeLessons(data.lessons.filter((l) => l.day === day)).map((block) => ({
        key: block.id,
        start: block.start,
        end: block.end,
        state: block.state,
        lesson: { block, data },
      })),
    ),
    ...items
      .filter((i) => i.date.hasTime)
      .map((item) => ({ key: item.key, item, ...minutesOn(item, day) })),
  ];
  const blocks = placeBlocks(entries);
  const from = Math.floor(Math.min(DAY_FROM, ...blocks.map((b) => b.start)) / 60) * 60;
  const to = Math.ceil(Math.max(DAY_TO, ...blocks.map((b) => b.end)) / 60) * 60;
  const y = (m: number) => (m - from) * PX;

  useEffect(() => {
    axisRef.current = column.current && { el: column.current, from, to };
  }, [axisRef, from, to]);

  // Heute zur aktuellen Zeit rollen, sonst zum Beginn; danach bleibt die Lage, wie sie ist
  const target = useRef(0);
  useEffect(() => {
    target.current = day === today ? nowMinute - 90 : from;
  });
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = (target.current - from) * PX;
  }, [day, from]);

  const past = (end: number) => day < today || (day === today && end <= nowMinute);
  return (
    <div
      ref={scroller}
      className="relative self-start overflow-y-auto rounded-xl border border-border lg:max-h-[calc(100dvh-230px)]"
      data-testid="today-timeline"
    >
      <div className="relative my-3" style={{ height: y(to) }}>
        {Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60).map((m) => (
          <div key={m} className="absolute inset-x-0" style={{ top: y(m) }}>
            <span
              className="absolute -top-2 pr-2 text-right text-[11px] leading-4 text-fg-subtle tabular-nums"
              style={{ width: AXIS }}
            >
              {clock(m)}
            </span>
            <span className="absolute right-0 border-t border-border/70" style={{ left: AXIS }} />
          </div>
        ))}
        <div
          ref={column}
          className={cn(
            'absolute inset-y-0 right-2 rounded-md transition-colors',
            isOver && 'bg-[color-mix(in_srgb,var(--accent)_6%,transparent)]',
          )}
          style={{ left: AXIS }}
        >
          <div ref={setNodeRef} className="absolute inset-0" />
          {blocks.map((b) =>
            b.lesson ? (
              <Block
                key={b.key}
                ws={ws}
                data={b.lesson.data}
                block={{ ...b.lesson.block, left: b.left, width: b.width }}
                subject={subjectMap(b.lesson.data.subjects).get(b.lesson.block.subjectId ?? '')}
                top={y(b.start)}
                height={(b.end - b.start) * PX}
                pixels={(width * b.width) / 100}
                past={past(b.end)}
              />
            ) : (
              <EventBlock
                key={b.key}
                item={b.item!}
                start={b.start}
                end={b.end}
                past={past(b.end)}
                style={{
                  top: y(b.start) + 1,
                  height: (b.end - b.start) * PX - 2,
                  left: `calc(${b.left}% + 2px)`,
                  width: `calc(${b.width}% - 4px)`,
                }}
                onOpen={() => onOpen(b.item!)}
              />
            ),
          )}
          {preview && (
            <div
              className="pointer-events-none absolute inset-x-0.5 z-20 overflow-hidden rounded-md border border-dashed border-accent bg-[color-mix(in_srgb,var(--accent)_14%,var(--bg))] px-1.5 text-[12px] leading-[18px]"
              style={{
                top: y(preview.start) + 1,
                height: Math.max(20, (preview.end - preview.start) * PX - 2),
              }}
              data-testid="today-preview"
            >
              <span className="font-semibold tabular-nums">{clock(preview.start)}</span>{' '}
              {preview.title}
            </div>
          )}
          {day === today && nowMinute >= from && nowMinute <= to && (
            <div
              className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-[var(--c-red)]"
              style={{ top: y(nowMinute) }}
            >
              <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-[var(--c-red)]" />
            </div>
          )}
          {!blocks.length && !preview && (
            <p className="pointer-events-none absolute inset-x-6 top-1/3 text-center text-[13px] text-fg-subtle">
              {t('timelineEmpty')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function EventBlock({
  item,
  start,
  end,
  past,
  style,
  onOpen,
}: {
  item: PlannerItemDto;
  start: number;
  end: number;
  past: boolean;
  style: CSSProperties;
  onOpen: () => void;
}) {
  const t = useTranslations('today');
  const drag = useDraggable({
    id: `timeline|${item.key}`,
    data: { item, onTimeline: true },
    disabled: !item.canEdit || item.done,
  });
  const short = (end - start) * PX < 34;
  return (
    <button
      type="button"
      ref={drag.setNodeRef}
      {...drag.listeners}
      onClick={onOpen}
      className={cn(
        'absolute flex flex-col items-start justify-start overflow-hidden rounded-md border-l-[3px] border-accent bg-[color-mix(in_srgb,var(--accent)_14%,var(--bg))] px-1.5 py-0.5 text-left text-[12px] leading-[15px] hover:brightness-95 touch:select-none dark:hover:brightness-125',
        short && 'flex-row items-center gap-1.5 py-0',
        (past || item.done) && 'saturate-50 [&>*]:opacity-60',
        item.done && 'line-through',
        drag.isDragging && 'opacity-40',
      )}
      style={style}
      data-testid="today-event"
      data-title={item.title}
      data-start={clock(start)}
    >
      <span className="max-w-full truncate font-semibold">{item.title || t('untitled')}</span>
      <span className="shrink-0 tabular-nums text-fg-muted">
        {item.date.end ? `${clock(start)} – ${clock(end % 1440)}` : clock(start)}
      </span>
    </button>
  );
}
