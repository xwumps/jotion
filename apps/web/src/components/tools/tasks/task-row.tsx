'use client';

import { useDraggable } from '@dnd-kit/core';
import type { TaskDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { CalendarClock, Check, CheckCircle2, Circle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type MouseEvent } from 'react';
import { optionSoft, optionStrong } from '@/lib/option-colors';
import { canSchedule, PRIORITY_COLORS } from '@/lib/tasks';
import { minuteOf } from '@/lib/timetable';
import { PageIcon } from '../../page/page-icon';
import { clock, useSchoolFormat } from '../../school/use-school';

/** Farbe des Kreises: Priorität, sonst zurückhaltend */
const ringColor = (t: TaskDto) =>
  t.priority && PRIORITY_COLORS[t.priority.rank]
    ? `var(--c-${PRIORITY_COLORS[t.priority.rank]})`
    : 'color-mix(in srgb, var(--fg) 38%, transparent)';

export function TaskRow({
  task: t,
  today,
  showDay,
  showSource,
  done,
  leaving,
  selected,
  selecting,
  cursor,
  onToggle,
  onSelect,
  onOpen,
  onSchedule,
}: {
  task: TaskDto;
  today: string;
  /** Tag anzeigen (steht sonst schon in der Überschrift) */
  showDay: boolean;
  showSource: boolean;
  /** Haken, auch schon während die Zeile verschwindet */
  done: boolean;
  leaving: boolean;
  selected: boolean;
  /** Auswahl läuft: Antippen wählt aus */
  selecting: boolean;
  cursor: boolean;
  onToggle: () => void;
  onSelect: (e: { shiftKey: boolean }) => void;
  onOpen: () => void;
  onSchedule: (rect: DOMRect) => void;
}) {
  const i18n = useTranslations('tasksTool');
  const fmt = useSchoolFormat();
  const row = useRef<HTMLLIElement | null>(null);
  const drag = useDraggable({
    id: t.key,
    data: { task: t },
    disabled: !canSchedule(t) || done || leaving,
  });
  useEffect(() => {
    if (cursor) row.current?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);
  const title = t.title || i18n('untitled');
  const ring = ringColor(t);
  const late = !done && t.endDay !== null && t.endDay < today;
  const time = t.date?.hasTime ? clock(minuteOf(t.date.start)) : null;
  const when = [showDay && t.day ? fmt.relative(t.day, today) : null, time]
    .filter(Boolean)
    .join(', ');
  const click = (e: MouseEvent) => {
    if (selecting || e.shiftKey || e.metaKey || e.ctrlKey) onSelect(e);
    else onOpen();
  };
  return (
    <li
      className={cn(
        'grid grid-rows-[1fr] transition-[grid-template-rows,opacity] duration-300 ease-out',
        leaving && 'pointer-events-none grid-rows-[0fr] opacity-0 delay-[550ms]',
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          ref={(el) => {
            drag.setNodeRef(el);
            row.current = el as unknown as HTMLLIElement;
          }}
          {...drag.listeners}
          className={cn(
            'group relative flex min-h-11 items-start gap-2.5 rounded-lg px-2 transition-colors touch:select-none touch:[-webkit-touch-callout:none]',
            selected ? 'bg-[color-mix(in_srgb,var(--accent)_12%,transparent)]' : 'hover:bg-hover',
            cursor && 'shadow-[inset_0_0_0_1.5px_var(--accent)]',
            drag.isDragging && 'opacity-40',
          )}
          data-testid="task-row"
          data-title={t.title}
          data-selected={selected}
        >
          <button
            type="button"
            role="checkbox"
            aria-checked={done}
            aria-label={i18n('done', { title })}
            disabled={!t.canCheck}
            onClick={onToggle}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className={cn(
              'jt-hit relative mt-3 flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-[background-color,transform] duration-150 active:scale-90 disabled:opacity-40',
              leaving && 'jt-check-pop',
            )}
            style={{ borderColor: ring, background: done ? ring : undefined, color: ring }}
            data-testid="task-check"
          >
            <Check
              className={cn(
                'size-3 transition-[opacity,transform] duration-150',
                done
                  ? 'text-white'
                  : 'scale-75 opacity-0 group-hover:opacity-50 touch:group-hover:opacity-0',
              )}
              strokeWidth={3.5}
            />
          </button>
          <button
            type="button"
            onClick={click}
            className="min-w-0 flex-1 py-2.5 text-left outline-none"
            data-testid="task-open"
          >
            <span
              className={cn(
                'flex items-center gap-1.5 text-[15px] leading-6 transition-colors duration-300',
                (done || !t.title) && 'text-fg-subtle',
              )}
            >
              {t.icon && <PageIcon icon={t.icon} className="shrink-0" />}
              <span className={cn('truncate', done && 'line-through')}>{title}</span>
            </span>
            {(when || showSource || t.tags.length > 0 || t.priority) && (
              <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-4 text-fg-subtle">
                {when && (
                  <span
                    className={cn(
                      'flex shrink-0 items-center gap-1 tabular-nums',
                      late
                        ? 'text-[var(--c-red)]'
                        : t.day === today && !done && 'text-[var(--c-green)]',
                    )}
                    data-testid="task-when"
                  >
                    <CalendarClock className="size-3" aria-hidden />
                    {when}
                  </span>
                )}
                {showSource && <span className="truncate">{t.source || i18n('untitled')}</span>}
                {[...(t.priority ? [t.priority] : []), ...t.tags].slice(0, 5).map((x) => (
                  <span
                    key={x.name}
                    className="max-w-[140px] truncate rounded px-1.5 py-px text-[11px]"
                    style={{ background: optionSoft(x.color), color: optionStrong(x.color) }}
                  >
                    {x.name}
                  </span>
                ))}
              </span>
            )}
          </button>
          <div
            className={cn(
              'mt-2 flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 touch:opacity-100',
              (selected || selecting) && 'opacity-100',
              leaving && 'invisible',
            )}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            {canSchedule(t) && !done && !selecting && (
              <button
                type="button"
                aria-label={i18n('scheduleOne', { title })}
                onClick={(e) => onSchedule(e.currentTarget.getBoundingClientRect())}
                className="jt-hit flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-active"
                data-testid="task-schedule"
              >
                <CalendarClock className="size-4" />
              </button>
            )}
            <button
              type="button"
              role="checkbox"
              aria-checked={selected}
              aria-label={i18n('select', { title })}
              onClick={onSelect}
              className={cn(
                'jt-hit flex size-7 items-center justify-center rounded-md hover:bg-active',
                selected ? 'text-accent' : 'text-fg-subtle',
                !selecting && 'touch:hidden',
              )}
              data-testid="task-select"
            >
              {selected ? <CheckCircle2 className="size-4" /> : <Circle className="size-4" />}
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}
