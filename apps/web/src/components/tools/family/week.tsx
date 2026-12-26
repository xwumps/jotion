'use client';

import {
  concerns,
  eventsOn,
  type FamilyDto,
  type FamilyEventDto,
  type FamilyPersonDto,
  type MealDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ChevronLeft, ChevronRight, Plus, Star, Utensils } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { addDays } from '@/components/database/views/dates';
import { weekNumber } from '@/lib/planner';
import { recipesHref } from '@/lib/recipes';
import { holidayOn } from '@/lib/timetable';
import { useIsNarrow } from '@/lib/touch';
import { useSchoolFormat, useSchoolRange } from '../../school/use-school';
import { IconButton } from '../../ui/icon-button';
import { ContactAvatar } from '../contacts/contact-avatar';
import { useMeals } from '../recipes/use-recipes';
import type { EventDraft } from './event-dialog';
import { EventCard } from './parts';
import { useDayFormat } from './use-family';

export type OpenEvent = (event: FamilyEventDto, day: string) => void;

/** Blättern durch Wochen oder Tage */
export function Pager({
  title,
  hint,
  onStep,
  onToday,
  today,
}: {
  title: string;
  hint?: string;
  onStep: (n: 1 | -1) => void;
  onToday: () => void;
  /** Schon bei heute? */
  today: boolean;
}) {
  const t = useTranslations('family');
  return (
    <div className="mb-3 flex items-center gap-1">
      <h2 className="mr-auto min-w-0 truncate text-[18px] font-bold tracking-tight">
        <span data-testid="family-range">{title}</span>
        {hint && <span className="ml-2 text-[13px] font-normal text-fg-subtle">{hint}</span>}
      </h2>
      <IconButton aria-label={t('previous')} onClick={() => onStep(-1)} data-testid="family-prev">
        <ChevronLeft />
      </IconButton>
      <button
        type="button"
        onClick={onToday}
        disabled={today}
        className="h-8 rounded-lg border border-border px-2.5 text-[13px] font-medium hover:bg-hover disabled:opacity-50 touch:h-10"
      >
        {t('today')}
      </button>
      <IconButton aria-label={t('next')} onClick={() => onStep(1)} data-testid="family-next">
        <ChevronRight />
      </IconButton>
    </div>
  );
}

/** Was es an einem Tag zu essen gibt, aus dem Wochenplan im Kochbuch */
export const mealsOf = (meals: MealDto[] | undefined, day: string) =>
  (meals ?? []).filter((m) => m.day === day && m.slot !== 'breakfast').map((m) => m.title);

/** Die Woche der Familie: am Computer je Person eine Spalte, auf dem Handy Tag für Tag */
export function Week({
  ws,
  data,
  start,
  home,
  today,
  onStart,
  onOpen,
  onNew,
  onPerson,
}: {
  ws: string;
  data: FamilyDto;
  /** Erster gezeigter Tag */
  start: string;
  /** Anfang, zu dem "Heute" zurückführt */
  home: string;
  today: string;
  onStart: (day: string) => void;
  onOpen: OpenEvent;
  onNew: (draft: EventDraft) => void;
  onPerson: (p: FamilyPersonDto | 'new') => void;
}) {
  const t = useTranslations('family');
  const fmt = useDayFormat();
  const school = useSchoolFormat();
  const narrow = useIsNarrow();
  const { people } = data;
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const end = days[6]!;
  const meals = useMeals(ws, start, end).data;
  const plans = useSchoolRange(ws, start, end).plans;
  const holiday = (day: string) => {
    for (const p of plans) {
      const h = holidayOn(day, p.holidays);
      if (h) return school.holiday(h);
    }
    return null;
  };
  const head = (day: string) => {
    const free = holiday(day);
    const food = mealsOf(meals, day);
    return (
      <>
        <span className="flex items-baseline gap-1.5 sm:block">
          <span
            className={cn(
              'text-[13px] font-medium',
              day === today ? 'text-accent' : 'text-fg-muted',
            )}
          >
            {fmt.day(day, { weekday: narrow ? 'long' : 'short' })}
          </span>
          <span
            className={cn(
              'text-[13px] tabular-nums sm:mt-0.5 sm:flex sm:size-8 sm:items-center sm:justify-center sm:rounded-full sm:text-[17px] sm:font-semibold',
              day === today && 'sm:bg-accent sm:text-white',
            )}
          >
            {fmt.day(day, narrow ? { day: 'numeric', month: 'long' } : { day: 'numeric' })}
          </span>
        </span>
        {free && (
          <span className="mt-1 block truncate text-[11px] text-[var(--c-orange)]" title={free}>
            {free}
          </span>
        )}
        {food.length > 0 && (
          <Link
            href={recipesHref(ws, 'plan')}
            className="mt-1 flex items-start gap-1 rounded text-[12px] leading-snug text-fg-muted hover:text-fg"
            data-testid="family-meal"
          >
            <Utensils className="mt-0.5 size-3 shrink-0" aria-hidden />
            <span className="line-clamp-2">{food.join(', ')}</span>
          </Link>
        )}
      </>
    );
  };
  const pager = (
    <Pager
      title={`${fmt.day(start, { day: 'numeric', month: 'short' })} – ${fmt.day(end, { day: 'numeric', month: 'short', year: 'numeric' })}`}
      hint={narrow ? undefined : t('week', { number: weekNumber(start) })}
      onStep={(n) => onStart(addDays(start, 7 * n))}
      onToday={() => onStart(home)}
      today={start === home}
    />
  );

  if (narrow)
    return (
      <div>
        {pager}
        <div className="flex flex-col divide-y divide-border">
          {days.map((day) => {
            const list = eventsOn(data.events, day);
            return (
              <section
                key={day}
                className="py-3"
                data-testid="family-day"
                data-day={day}
                data-today={day === today}
              >
                <div className="mb-1.5 flex items-start">
                  <div className="min-w-0 flex-1">{head(day)}</div>
                  <IconButton
                    aria-label={t('newOn', { day: fmt.long(day) })}
                    onClick={() => onNew({ day })}
                    data-testid="family-add"
                  >
                    <Plus />
                  </IconButton>
                </div>
                <div className="flex flex-col gap-1.5">
                  {list.map((e) => (
                    <EventCard
                      key={e.id}
                      event={e}
                      people={people}
                      faces
                      tint={people.find((p) => p.id === e.personIds[0])?.color}
                      day={day}
                      onOpen={onOpen}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    );

  const columns = { gridTemplateColumns: `104px repeat(${people.length}, minmax(132px, 1fr))` };
  return (
    <div>
      {pager}
      <div className="overflow-x-auto rounded-2xl border border-border">
        <div className="min-w-max">
          <div
            className="grid border-b border-border bg-[color-mix(in_srgb,var(--hover)_60%,transparent)]"
            style={columns}
          >
            <span />
            {people.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onPerson(p)}
                className="flex min-w-0 items-center gap-2 border-l border-border px-2.5 py-2 text-left hover:bg-hover"
                data-testid="family-person"
                data-name={p.name}
              >
                <ContactAvatar contact={p} size={28} />
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{p.name}</span>
                {p.stars > 0 && (
                  <span className="flex items-center gap-0.5 text-[12px] tabular-nums text-fg-muted">
                    <Star className="size-3 fill-[var(--c-yellow)] text-[var(--c-yellow)]" />
                    {p.stars}
                  </span>
                )}
              </button>
            ))}
          </div>
          {days.map((day) => {
            const list = eventsOn(data.events, day);
            const common = list.filter((e) => !e.personIds.length);
            const own = list.filter((e) => e.personIds.length);
            return (
              <div
                key={day}
                className={cn(
                  'grid border-t border-border first-of-type:border-t-0',
                  day === today && 'bg-[color-mix(in_srgb,var(--accent)_5%,transparent)]',
                  day < today && 'opacity-60',
                )}
                style={columns}
                data-testid="family-day"
                data-day={day}
                data-today={day === today}
              >
                <div className={cn('px-3 py-2', common.length > 0 && 'row-span-2')}>
                  {head(day)}
                </div>
                {common.length > 0 && (
                  <div
                    className="flex flex-col gap-1 border-l border-border px-1.5 pt-1.5"
                    style={{ gridColumn: `2 / -1` }}
                  >
                    {common.map((e) => (
                      <EventCard key={e.id} event={e} people={people} day={day} onOpen={onOpen} />
                    ))}
                  </div>
                )}
                {people.map((p) => (
                  <div
                    key={p.id}
                    className="group/cell flex min-h-[64px] min-w-0 flex-col gap-1 border-l border-border p-1.5"
                    data-testid="family-cell"
                    data-name={p.name}
                  >
                    {own
                      .filter((e) => concerns(e, p.id))
                      .map((e) => (
                        <EventCard
                          key={e.id}
                          event={e}
                          people={people}
                          tint={p.color}
                          helperFor={!e.personIds.includes(p.id)}
                          day={day}
                          onOpen={onOpen}
                        />
                      ))}
                    <button
                      type="button"
                      onClick={() => onNew({ day, personIds: [p.id] })}
                      aria-label={t('newFor', { name: p.name, day: fmt.long(day) })}
                      className="flex min-h-6 flex-1 items-center justify-center rounded-lg text-fg-subtle opacity-0 transition-opacity hover:bg-hover focus-visible:opacity-100 group-hover/cell:opacity-100 touch:opacity-40"
                      data-testid="family-add"
                    >
                      <Plus className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
