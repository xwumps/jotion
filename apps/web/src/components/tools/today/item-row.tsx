'use client';

import { useDraggable } from '@dnd-kit/core';
import type { DateValue, PlannerItemDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  CalendarClock,
  CalendarDays,
  Check,
  MoreHorizontal,
  Sun,
  Sunrise,
  TimerOff,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { pageHref } from '@/lib/format';
import { moveToDay, nextMonday, withoutTime } from '@/lib/planner';
import { minuteOf } from '@/lib/timetable';
import { formatDate } from '../../database/property-meta';
import { addDays } from '../../database/views/dates';
import { PageIcon } from '../../page/page-icon';
import { clock } from '../../school/use-school';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/menu';

export interface ItemActions {
  toggle: (item: PlannerItemDto) => void;
  move: (item: PlannerItemDto, date: DateValue) => void;
  /** Dialog für Datum und Uhrzeit */
  edit: (item: PlannerItemDto) => void;
  open: (item: PlannerItemDto) => void;
}

/** Runder Haken; ein Eintrag ohne Spalte zum Abhaken ist ein Termin und bekommt einen Punkt */
function CheckButton({ item, onToggle }: { item: PlannerItemDto; onToggle: () => void }) {
  const t = useTranslations('today');
  if (!item.check && item.kind === 'row')
    return (
      <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden>
        <span className="size-2 rounded-full bg-[var(--c-blue)]" />
      </span>
    );
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={item.done}
      aria-label={t('done', { title: item.title || t('untitled') })}
      disabled={!item.canCheck}
      onClick={onToggle}
      className={cn(
        'jt-hit flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors disabled:opacity-50',
        item.done
          ? 'border-accent bg-accent text-white'
          : 'border-[color-mix(in_srgb,var(--fg)_35%,transparent)] text-transparent hover:border-accent hover:text-accent',
      )}
      data-testid="today-check"
    >
      <Check className="size-3" strokeWidth={3} />
    </button>
  );
}

export function ItemRow({
  ws,
  item,
  day,
  today,
  actions,
  late,
}: {
  ws: string;
  item: PlannerItemDto;
  /** Tag, unter dem der Eintrag steht */
  day: string;
  today: string;
  actions: ItemActions;
  late?: boolean;
}) {
  const t = useTranslations('today');
  const locale = useLocale();
  const drag = useDraggable({
    id: `${late ? 'late' : day}|${item.key}`,
    data: { item },
    disabled: !item.canEdit || item.done,
  });
  const title = item.title || t('untitled');
  const time =
    item.date.hasTime && item.day === day
      ? clock(minuteOf(item.date.start)) +
        (item.date.end && item.endDay === day ? ` – ${clock(minuteOf(item.date.end))}` : '')
      : null;
  const text = (
    <>
      <span
        className={cn(
          'block truncate text-[14px]',
          (item.done || !item.title) && 'text-fg-subtle',
          item.done && 'line-through',
        )}
      >
        {title}
      </span>
      <span className="flex min-w-0 items-center gap-1 text-[12px] text-fg-subtle">
        {time && (
          <span
            className={cn('shrink-0 tabular-nums', !item.done && 'text-fg-muted')}
            data-testid="today-time"
          >
            {time}
          </span>
        )}
        {time && <span aria-hidden>·</span>}
        <span className="truncate">{item.source || t('untitled')}</span>
      </span>
    </>
  );
  const main = 'min-w-0 flex-1 py-1 text-left outline-none focus-visible:underline';
  const to = (d: string) => actions.move(item, moveToDay(item.date, item.day, d));
  return (
    <li
      ref={drag.setNodeRef}
      {...drag.listeners}
      className={cn(
        'group flex min-h-11 items-center gap-2.5 rounded-lg px-2 hover:bg-hover touch:select-none touch:[-webkit-touch-callout:none]',
        drag.isDragging && 'opacity-40',
      )}
      data-testid="today-item"
      data-title={item.title}
    >
      <CheckButton item={item} onToggle={() => actions.toggle(item)} />
      {item.icon && <PageIcon icon={item.icon} className="shrink-0" />}
      {item.kind === 'todo' ? (
        <Link
          href={`${pageHref(ws, item.pageId)}#${encodeURIComponent(item.blockId!)}`}
          className={main}
          draggable={false}
        >
          {text}
        </Link>
      ) : (
        <button
          type="button"
          className={main}
          onClick={() => actions.open(item)}
          data-testid="today-open"
        >
          {text}
        </button>
      )}
      {late && (
        <span className="shrink-0 text-[12px] text-[var(--c-red)]">
          {formatDate({ start: item.day, end: null, hasTime: false, timeZone: null }, locale, {
            dateFormat: 'short',
          })}
        </span>
      )}
      {item.canEdit && (
        <Menu>
          <MenuTrigger asChild>
            <IconButton
              aria-label={t('menu', { title })}
              // Der Knopf öffnet das Menü und beginnt kein Ziehen
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 touch:opacity-100"
              data-testid="today-item-menu"
            >
              <MoreHorizontal />
            </IconButton>
          </MenuTrigger>
          <MenuContent align="end">
            {item.day !== today && (
              <MenuItem icon={Sun} onSelect={() => to(today)} data-testid="today-move-today">
                {t('moveToday')}
              </MenuItem>
            )}
            {item.day !== addDays(today, 1) && (
              <MenuItem
                icon={Sunrise}
                onSelect={() => to(addDays(today, 1))}
                data-testid="today-move-tomorrow"
              >
                {t('moveTomorrow')}
              </MenuItem>
            )}
            {item.day !== nextMonday(today) && (
              <MenuItem
                icon={CalendarDays}
                onSelect={() => to(nextMonday(today))}
                data-testid="today-move-week"
              >
                {t('moveNextWeek')}
              </MenuItem>
            )}
            <MenuSeparator />
            <MenuItem
              icon={CalendarClock}
              onSelect={() => actions.edit(item)}
              data-testid="today-edit-date"
            >
              {t(item.kind === 'todo' ? 'editDate' : 'editDateTime')}
            </MenuItem>
            {item.date.hasTime && (
              <MenuItem
                icon={TimerOff}
                onSelect={() => actions.move(item, withoutTime(item.date, item.day))}
                data-testid="today-remove-time"
              >
                {t('removeTime')}
              </MenuItem>
            )}
          </MenuContent>
        </Menu>
      )}
    </li>
  );
}
