'use client';

import { CalendarDays, CalendarX2, Sun, Sunrise, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { nextMonday } from '@/lib/planner';
import { addDays } from '../../database/views/dates';
import { useSchoolFormat } from '../../school/use-school';
import { Calendar } from '../../ui/date-picker';
import { Popover, PopoverAnchor, PopoverContent } from '../../ui/popover';

/** Tag wählen: übliche Ziele und ein Monatskalender */
export function SchedulePopover({
  rect,
  today,
  value,
  removable,
  onPick,
  onClose,
}: {
  rect: DOMRect;
  today: string;
  value: string | null;
  /** "Kein Datum" anbieten */
  removable: boolean;
  onPick: (day: string | null) => void;
  onClose: () => void;
}) {
  const t = useTranslations('tasksTool');
  const fmt = useSchoolFormat();
  const anchor = useRef({ getBoundingClientRect: () => rect });
  const tomorrow = addDays(today, 1);
  const monday = nextMonday(today);
  const option = (id: string, Icon: LucideIcon, color: string, day: string | null) => (
    <button
      key={id}
      type="button"
      onClick={() => onPick(day)}
      className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[14px] hover:bg-hover touch:h-10"
      data-testid={`schedule-${id}`}
    >
      <Icon className="size-4 shrink-0" style={{ color }} />
      <span className="flex-1">{t(`schedule.${id}`)}</span>
      {day && (
        <span className="text-[12px] text-fg-subtle">{fmt.day(day, { weekday: 'short' })}</span>
      )}
    </button>
  );
  return (
    <Popover open onOpenChange={(o) => !o && onClose()}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        align="end"
        className="w-[264px] p-2"
        aria-label={t('schedule.title')}
        data-testid="schedule-popover"
      >
        {option('today', Sun, 'var(--c-yellow)', today)}
        {option('tomorrow', Sunrise, 'var(--c-orange)', tomorrow)}
        {option('nextWeek', CalendarDays, 'var(--c-purple)', monday)}
        {removable && option('none', CalendarX2, 'var(--fg-subtle)', null)}
        <div className="my-2 border-t border-border" />
        <Calendar value={value} onSelect={onPick} />
      </PopoverContent>
    </Popover>
  );
}
