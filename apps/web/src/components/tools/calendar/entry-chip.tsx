'use client';

import { cn } from '@jotion/ui';
import { Cake, Check, Palmtree } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';
import type { Bar } from '@/lib/calendar';
import { isBar } from '@/lib/calendar';
import { minuteOf } from '@/lib/timetable';
import { clock, colorVars } from '../../school/use-school';
import { DRAFT, type Entry } from './entries';
import type { BeginDrag } from './use-calendar-drag';

export type OpenEntry = (entry: Entry, rect: DOMRect) => void;

/** Beschriftung für Vorleseprogramme und Hinweise */
export function useEntryLabel() {
  const t = useTranslations('calendarTool');
  return (e: Entry) =>
    [
      e.title || t(e.key === DRAFT ? 'newEntry' : 'untitled'),
      e.date.hasTime &&
        clock(minuteOf(e.date.start)) + (e.date.end ? ` – ${clock(minuteOf(e.date.end))}` : ''),
      e.source,
      e.done && t('isDone'),
    ]
      .filter(Boolean)
      .join(', ');
}

/** Balken (ganztägig, mehrtägig) oder im Monat eine Zeile mit Punkt und Uhrzeit */
export function EntryBar({
  entry: e,
  days,
  height,
  past,
  dragging,
  begin,
  onOpen,
}: {
  entry: Entry & Bar;
  days: number;
  height: number;
  past: boolean;
  dragging: boolean;
  begin: BeginDrag;
  onOpen: OpenEntry;
}) {
  const t = useTranslations('calendarTool');
  const label = useEntryLabel()(e);
  const { fg, bg } = colorVars(e.color);
  const dot = !isBar(e);
  const movable = e.canEdit && !e.holiday;
  const style: CSSProperties = {
    top: e.lane * height + 1,
    height: height - 2,
    left: `calc(${(e.col / days) * 100}% + ${e.before ? 0 : 2}px)`,
    width: `calc(${(e.span / days) * 100}% - ${(e.before ? 0 : 2) + (e.after ? 0 : 3)}px)`,
    ...(!dot && { background: bg, borderLeftColor: fg }),
  };
  return (
    <div
      className={cn(
        'group/bar pointer-events-auto absolute flex min-w-0 items-center text-[12px] leading-none transition-[filter,opacity,box-shadow]',
        dot
          ? 'rounded-md hover:bg-hover'
          : 'border-l-[3px] hover:brightness-95 dark:hover:brightness-125',
        !dot && !e.before && 'rounded-l-md',
        !dot && !e.after && 'rounded-r-md',
        !dot && e.before && 'border-l-0',
        (past || e.done) && 'opacity-60',
        (dragging || e.key === DRAFT) && 'z-10 opacity-100 shadow-popover',
      )}
      style={style}
    >
      <button
        type="button"
        onPointerDown={(ev) => (movable ? begin(ev, 'move', e) : ev.stopPropagation())}
        onClick={(ev) => !e.holiday && onOpen(e, ev.currentTarget.getBoundingClientRect())}
        className={cn(
          'flex h-full min-w-0 flex-1 items-center gap-1 rounded-md px-1.5 text-left max-sm:px-0.5 touch:select-none touch:[-webkit-touch-callout:none]',
          e.holiday && 'cursor-default',
        )}
        title={label}
        aria-label={label}
        data-testid="cal-entry"
        data-title={e.title}
        data-draft={e.key === DRAFT || undefined}
        data-day={e.day}
      >
        {dot && (
          <span
            className="size-[7px] shrink-0 rounded-full max-sm:hidden"
            style={{ background: fg }}
          />
        )}
        {e.holiday && <Palmtree className="size-3 shrink-0" style={{ color: fg }} aria-hidden />}
        {e.contactId && <Cake className="size-3 shrink-0" style={{ color: fg }} aria-hidden />}
        {e.done && <Check className="size-3 shrink-0" style={{ color: fg }} strokeWidth={3} />}
        {dot && (
          <span className="shrink-0 tabular-nums text-fg-muted max-sm:hidden">
            {clock(minuteOf(e.date.start))}
          </span>
        )}
        <span
          className={cn(
            'truncate font-medium leading-[16px] max-sm:text-clip max-sm:text-[10px]',
            e.done && 'line-through',
          )}
          style={{ color: `color-mix(in srgb, ${fg} ${dot ? 45 : 70}%, var(--fg))` }}
        >
          {e.title || t(e.key === DRAFT ? 'newEntry' : 'untitled')}
        </span>
      </button>
      {movable && !e.date.hasTime && e.kind === 'row' && !e.after && (
        <span
          onPointerDown={(ev) => begin(ev, 'resize', e)}
          className="absolute inset-y-0 right-0 w-2 cursor-ew-resize touch:hidden"
          data-testid="cal-resize-day"
          aria-hidden
        />
      )}
    </div>
  );
}

/** Eintrag mit Uhrzeit auf der Zeitleiste; die untere Kante ändert die Dauer */
export function EntryBlock({
  entry: e,
  start,
  end,
  style,
  height,
  pixels,
  past,
  dragging,
  resizable,
  begin,
  onOpen,
}: {
  entry: Entry;
  start: number;
  end: number;
  style: CSSProperties;
  height: number;
  /** Breite des Blocks */
  pixels: number;
  past: boolean;
  dragging: boolean;
  /** Letzter Abschnitt des Eintrags */
  resizable: boolean;
  begin: BeginDrag;
  onOpen: OpenEntry;
}) {
  const t = useTranslations('calendarTool');
  const label = useEntryLabel()(e);
  const { fg, bg } = colorVars(e.color);
  const short = height < 34;
  const draft = e.key === DRAFT;
  // Viele nebeneinander: nur noch der Titel, umbrochen
  const slim = pixels < 56;
  return (
    <div
      className={cn(
        'absolute transition-[filter,box-shadow]',
        dragging || draft ? 'z-20' : 'hover:z-10 hover:brightness-95 dark:hover:brightness-125',
      )}
      style={style}
    >
      <button
        type="button"
        onPointerDown={(ev) => (e.canEdit ? begin(ev, 'move', e) : ev.stopPropagation())}
        onClick={(ev) => onOpen(e, ev.currentTarget.getBoundingClientRect())}
        className={cn(
          'flex size-full flex-col items-start overflow-hidden rounded-md border-l-[3px] px-1.5 py-[3px] text-left text-[12px] leading-[15px] shadow-[0_0_0_1px_var(--bg)] touch:select-none touch:[-webkit-touch-callout:none]',
          short && 'flex-row items-center gap-1.5 py-0',
          slim && 'px-1 text-[11px] leading-[14px]',
          (past || e.done) && !dragging && '[&>*]:opacity-60 saturate-50',
          (dragging || draft) && 'shadow-popover',
        )}
        style={{ background: bg, borderLeftColor: fg }}
        title={label}
        aria-label={label}
        data-testid="cal-entry"
        data-title={e.title}
        data-draft={e.key === DRAFT || undefined}
        data-start={clock(start)}
        data-end={clock(end % 1440)}
        data-day={e.day}
      >
        <span
          className={cn(
            'max-w-full font-semibold',
            slim ? 'hyphens-auto break-words' : height > 62 ? 'line-clamp-2' : 'truncate',
            e.done && 'line-through',
          )}
          style={{ color: `color-mix(in srgb, ${fg} 70%, var(--fg))` }}
        >
          {e.title || t(draft ? 'newEntry' : 'untitled')}
        </span>
        {!slim && (
          <span className="max-w-full shrink-0 truncate tabular-nums text-fg-muted">
            {pixels < 100 || !e.date.end ? clock(start) : `${clock(start)} – ${clock(end % 1440)}`}
          </span>
        )}
        {height > 62 && pixels > 90 && e.source && (
          <span className="mt-auto max-w-full truncate text-[11px] text-fg-muted opacity-80">
            {e.source}
          </span>
        )}
      </button>
      {e.canEdit && resizable && e.kind === 'row' && (
        <span
          onPointerDown={(ev) => begin(ev, 'resize', e)}
          className="absolute inset-x-0 -bottom-0.5 flex h-2 cursor-ns-resize items-center justify-center touch:h-3"
          data-testid="cal-resize"
          aria-hidden
        >
          <span
            className="hidden h-[3px] w-5 rounded-full touch:block"
            style={{ background: `color-mix(in srgb, ${fg} 50%, transparent)` }}
          />
        </span>
      )}
    </div>
  );
}
