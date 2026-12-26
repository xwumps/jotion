'use client';

import { concerns, dutiesOn, eventsOn, type FamilyDto } from '@jotion/shared';
import { Star, Utensils, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { addDays } from '@/components/database/views/dates';
import { useFullscreen, useWakeLock } from '@/lib/screen';
import { colorVars, useNow } from '../../school/use-school';
import { ContactAvatar } from '../contacts/contact-avatar';
import { useMeals } from '../recipes/use-recipes';
import { NoteCard } from './board';
import { DutyRow, useChecking } from './chores';
import { EventCard, timeText } from './parts';
import { useDayFormat, type FamilyActions } from './use-family';
import { mealsOf } from './week';

/** Für das Tablet in der Küche: heute auf einen Blick, der Bildschirm bleibt an */
export function Wall({
  ws,
  data,
  today,
  actions,
  onClose,
}: {
  ws: string;
  data: FamilyDto;
  today: string;
  actions: FamilyActions;
  onClose: () => void;
}) {
  const t = useTranslations('family');
  const fmt = useDayFormat();
  const now = useNow();
  useWakeLock();
  useFullscreen();
  const { check, party } = useChecking(data, today, today, actions);
  const tomorrow = addDays(today, 1);
  const meals = useMeals(ws, today, tomorrow).data;
  const food = mealsOf(meals, today);
  const events = eventsOn(data.events, today);
  const common = events.filter((e) => !e.personIds.length);
  const next = eventsOn(data.events, tomorrow);
  const duties = dutiesOn(data.chores, data.checks, today, today);
  const open = duties.filter((d) => !d.personId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="menu"]')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col gap-[1.2em] overflow-y-auto bg-bg p-[clamp(14px,2.2vw,36px)] text-[clamp(15px,1.25vw,22px)]"
      role="region"
      aria-label={t('wall')}
      data-testid="family-wall"
    >
      <header className="flex flex-wrap items-end gap-x-[1.5em] gap-y-2">
        <span className="text-[3.6em] font-bold leading-none tracking-tight tabular-nums">
          {String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}
        </span>
        <span className="pb-[0.3em] text-[1.4em] font-medium text-fg-muted">{fmt.long(today)}</span>
        {food.length > 0 && (
          <span className="flex min-w-0 items-center gap-2 pb-[0.45em] text-[1.1em]">
            <Utensils className="size-[1em] shrink-0 text-[var(--c-orange)]" aria-hidden />
            <span className="truncate">{food.join(', ')}</span>
          </span>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label={t('wallClose')}
          className="ml-auto flex size-11 items-center justify-center self-start rounded-full text-fg-muted hover:bg-hover"
          data-testid="family-wall-close"
        >
          <X className="size-6" />
        </button>
      </header>

      {common.length > 0 && (
        <div className="flex flex-col gap-2">
          {common.map((e) => (
            <EventCard key={e.id} event={e} people={data.people} day={today} large />
          ))}
        </div>
      )}

      <div className="grid flex-1 content-start gap-[1em] [grid-template-columns:repeat(auto-fit,minmax(min(15em,100%),1fr))]">
        {data.people.map((p) => {
          const mine = events.filter((e) => e.personIds.length && concerns(e, p.id));
          const todo = duties.filter((d) => d.personId === p.id);
          return (
            <section
              key={p.id}
              className="jt-app-card !transform-none p-[0.9em]"
              style={{ ['--app' as string]: colorVars(p.color).fg }}
              data-testid="family-wall-person"
              data-name={p.name}
            >
              <div className="mb-[0.6em] flex items-center gap-[0.6em]">
                <ContactAvatar contact={p} size={44} />
                <span className="min-w-0 flex-1 truncate text-[1.2em] font-semibold">{p.name}</span>
                <span className="flex items-center gap-1 font-semibold tabular-nums">
                  {p.stars}
                  <Star className="size-[1em] fill-[var(--c-yellow)] text-[var(--c-yellow)]" />
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                {mine.map((e) => (
                  <EventCard
                    key={e.id}
                    event={e}
                    people={data.people}
                    tint={p.color}
                    helperFor={!e.personIds.includes(p.id)}
                    day={today}
                    large
                  />
                ))}
                {!mine.length && !todo.length && (
                  <p className="text-[0.9em] text-fg-subtle">{t('nothing')}</p>
                )}
              </div>
              {todo.length > 0 && (
                <div className="mt-2">
                  {todo.map((d) => (
                    <DutyRow
                      key={`${d.chore.id}${d.day}`}
                      duty={d}
                      person={p}
                      people={data.people}
                      onCheck={check}
                      large
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}
        {open.length > 0 && (
          <section className="rounded-2xl border border-border p-[0.9em]">
            <h2 className="mb-1 text-[1.2em] font-semibold">{t('whoever')}</h2>
            {open.map((d) => (
              <DutyRow
                key={`${d.chore.id}${d.day}`}
                duty={d}
                person={null}
                people={data.people}
                onCheck={check}
                large
              />
            ))}
          </section>
        )}
      </div>

      {next.length > 0 && (
        <p className="text-fg-muted" data-testid="family-tomorrow">
          <b className="font-semibold text-fg">{t('tomorrow')}</b>{' '}
          {next
            .map((e) =>
              [
                timeText(e)?.slice(0, 5),
                e.title,
                e.personIds.length &&
                  `(${data.people
                    .filter((p) => e.personIds.includes(p.id))
                    .map((p) => p.name)
                    .join(', ')})`,
              ]
                .filter(Boolean)
                .join(' '),
            )
            .join(' · ')}
        </p>
      )}
      {data.notes.length > 0 && (
        <div className="grid gap-[1em] [grid-template-columns:repeat(auto-fill,minmax(11em,1fr))]">
          {data.notes.slice(0, 6).map((n) => (
            <NoteCard key={n.id} note={n} data={data} />
          ))}
        </div>
      )}
      {party}
    </div>
  );
}
