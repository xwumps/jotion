'use client';

import type { CalendarSourceDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Check, ExternalLink, Eye, MoreHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { pageHref } from '@/lib/format';
import { setCalendarPrefs, useCalendarPrefs } from '@/lib/calendar-prefs';
import { colorVars } from '../../school/use-school';
import { Calendar } from '../../ui/date-picker';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from '../../ui/menu';
import { BIRTHDAYS, CALENDAR_COLORS, FAMILY, SCHOOL, SHARED, TODOS } from './entries';

/** Mini-Monat und die Kalender zum Ein- und Ausblenden */
export function CalendarSidebar({
  ws,
  days,
  marked,
  calendars,
  extra,
  colorOf,
  onPick,
}: {
  ws: string;
  /** Gezeigter Zeitraum, im Mini-Monat hinterlegt */
  days: string[] | null;
  marked: ReadonlySet<string>;
  calendars: CalendarSourceDto[];
  /** Kalender ohne eigene Datenbank: Stundenplan, To-dos, einzeln Geteiltes, Geburtstage, Familie */
  extra: string[];
  colorOf: (id: string) => string;
  onPick: (day: string) => void;
}) {
  const t = useTranslations('calendarTool');
  const router = useRouter();
  const prefs = useCalendarPrefs(ws);
  const names: Record<string, string> = {
    [SCHOOL]: t('timetable'),
    [TODOS]: t('todos'),
    [SHARED]: t('shared'),
    [BIRTHDAYS]: t('birthdays'),
    [FAMILY]: t('family'),
  };
  const all = [
    ...calendars.map((c) => ({ id: c.id, name: c.title || t('untitled'), page: true })),
    ...extra.map((id) => ({ id, name: names[id]!, page: false })),
  ];
  const toggle = (id: string) =>
    setCalendarPrefs(ws, {
      hidden: prefs.hidden.includes(id)
        ? prefs.hidden.filter((x) => x !== id)
        : [...prefs.hidden, id],
    });
  const only = (id: string) => {
    const others = all.map((c) => c.id).filter((x) => x !== id);
    // Noch einmal: wieder alle
    const alone = !prefs.hidden.includes(id) && others.every((x) => prefs.hidden.includes(x));
    setCalendarPrefs(ws, { hidden: alone ? [] : others });
  };
  return (
    <div className="flex flex-col gap-5" data-testid="cal-sidebar">
      <Calendar
        value={days?.[0] ?? null}
        rangeEnd={days && days.length > 1 ? days[days.length - 1] : null}
        marked={marked}
        onSelect={onPick}
      />
      <section>
        <h3 className="px-1.5 text-[12px] font-medium text-fg-subtle">{t('calendars')}</h3>
        <ul className="mt-1">
          {all.map((c) => {
            const on = !prefs.hidden.includes(c.id);
            const { fg } = colorVars(colorOf(c.id));
            return (
              <li key={c.id} className="group flex items-center rounded-lg pr-1 hover:bg-hover">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(c.id)}
                  className="flex h-8 min-w-0 flex-1 items-center gap-2.5 px-1.5 text-left text-[13px] touch:h-11 touch:text-[15px]"
                  data-testid="cal-source-toggle"
                  data-title={c.name}
                >
                  <span
                    className="flex size-4 shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition-colors"
                    style={{ borderColor: fg, background: on ? fg : 'transparent' }}
                  >
                    <Check
                      className={cn('size-3 text-white transition-transform', !on && 'scale-0')}
                      strokeWidth={3.5}
                    />
                  </span>
                  <span className={cn('truncate', !on && 'text-fg-subtle')}>{c.name}</span>
                </button>
                <Menu>
                  <MenuTrigger asChild>
                    <IconButton
                      aria-label={t('calendarMenu', { title: c.name })}
                      className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 touch:opacity-100"
                      data-testid="cal-source-menu"
                    >
                      <MoreHorizontal />
                    </IconButton>
                  </MenuTrigger>
                  <MenuContent align="end">
                    <MenuItem icon={Eye} onSelect={() => only(c.id)} data-testid="cal-only">
                      {t('only')}
                    </MenuItem>
                    {c.page && (
                      <MenuItem
                        icon={ExternalLink}
                        onSelect={() => router.push(pageHref(ws, c.id))}
                      >
                        {t('openDatabase')}
                      </MenuItem>
                    )}
                    {c.id !== SCHOOL && (
                      <>
                        <MenuLabel>{t('color')}</MenuLabel>
                        <div className="grid grid-cols-9 gap-1 px-2 pb-2 pt-0.5">
                          {CALENDAR_COLORS.map((color) => (
                            <button
                              key={color}
                              type="button"
                              aria-label={t(`colors.${color}`)}
                              aria-pressed={colorOf(c.id) === color}
                              onClick={() =>
                                setCalendarPrefs(ws, {
                                  colors: { ...prefs.colors, [c.id]: color },
                                })
                              }
                              className={cn(
                                'size-5 rounded-full transition-transform hover:scale-110',
                                colorOf(c.id) === color &&
                                  'shadow-[0_0_0_2px_var(--bg-elevated),0_0_0_4px_var(--fg-subtle)]',
                              )}
                              style={{ background: `var(--c-${color})` }}
                              data-testid={`cal-color-${color}`}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </MenuContent>
                </Menu>
              </li>
            );
          })}
        </ul>
        {!calendars.length && (
          <p className="px-1.5 pt-1 text-[12px] text-fg-subtle">{t('noCalendars')}</p>
        )}
      </section>
    </div>
  );
}
