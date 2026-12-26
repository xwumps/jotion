'use client';

import type { PlannerItemDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ArrowRight, Check, Flame } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { pageHref } from '@/lib/format';
import { isTask, type DaySummary } from '@/lib/tool-stats';
import { toolHref, TOOLS } from '@/lib/tools';
import { formatDate, relativeDay } from '../database/property-meta';
import { PageIcon } from '../page/page-icon';
import { AppIcon } from '../tools/app-icon';
import { useChangeItems } from '../tools/today/use-planner';
import { useHabits } from '../tools/use-habits';

const MAX = 5;

/** Kachel mit Kopf, der zur App führt */
export function Tile({
  ws,
  id,
  note,
  className,
  children,
}: {
  ws: string;
  id: string;
  note?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const t = useTranslations('tools');
  const color = TOOLS.find((x) => x.id === id)!.color;
  return (
    <section
      className={cn('jt-app-card flex min-w-0 flex-col p-4', className)}
      style={{ ['--app' as string]: `var(--c-${color})` }}
      data-testid={`home-tile-${id}`}
    >
      <Link
        href={toolHref(ws, id)}
        className="group/t mb-2.5 flex items-center gap-2.5 outline-none"
      >
        <AppIcon id={id} size={26} />
        <h2 className="truncate text-[15px] font-semibold">{t(`items.${id}.name`)}</h2>
        <span className="ml-auto flex items-center gap-1 whitespace-nowrap text-[13px] text-fg-muted">
          {note}
          <ArrowRight
            className="size-3.5 transition-transform group-hover/t:translate-x-0.5"
            aria-hidden
          />
        </span>
      </Link>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="my-auto py-3 text-[14px] text-fg-muted">{children}</p>;
}

/** Runder Haken in der Farbe der App */
function Tick({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={cn(
        'jt-hit flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-all active:scale-90',
        on
          ? 'border-[var(--app)] bg-[var(--app)] text-white'
          : 'border-[color-mix(in_srgb,var(--fg)_35%,transparent)] text-transparent hover:border-[var(--app)]',
      )}
    >
      <Check className="size-3" strokeWidth={3.5} />
    </button>
  );
}

/** Der heutige Tag auf der Startseite: Aufgaben, Gewohnheiten und Karten, gleich hier abhakbar */
export function HomeToday({ ws, day }: { ws: string; day: DaySummary }) {
  const t = useTranslations('home');
  const locale = useLocale();
  const change = useChangeItems(ws);
  const { check } = useHabits(ws);
  const untitled = useTranslations('common')('untitled');
  const late = new Set(day.overdue);
  const list = [...day.overdue, ...day.items.filter((i) => !i.done)];
  const time = (i: PlannerItemDto) => {
    if (late.has(i))
      return relativeDay(i.day, locale) || formatDate(i.date, locale, { dateFormat: 'short' });
    if (!i.date.hasTime || i.day !== day.today) return null;
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(
      new Date(i.date.start),
    );
  };

  return (
    <div className="mt-5 grid gap-3.5 md:grid-cols-2 lg:grid-cols-12" data-testid="home-today">
      <Tile
        ws={ws}
        id="today"
        note={list.length > MAX ? t('more', { count: list.length - MAX }) : null}
        className="md:col-span-2 lg:col-span-5"
      >
        {!list.length && !day.loading && <Empty>{t('noTasks')}</Empty>}
        <ul>
          {list.slice(0, MAX).map((i) => (
            <li key={i.key} className="flex min-h-9 items-center gap-2.5" data-testid="home-item">
              {isTask(i) && i.canCheck ? (
                <Tick
                  on={i.done}
                  label={t('done', { title: i.title || untitled })}
                  onClick={() => change.mutate([{ item: i, done: true }])}
                />
              ) : (
                <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden>
                  <span className="size-2 rounded-full bg-[var(--app)]" />
                </span>
              )}
              <Link
                href={pageHref(ws, i.pageId)}
                className="min-w-0 flex-1 truncate text-[14px] hover:underline"
              >
                {i.title || untitled}
              </Link>
              <span
                className={cn(
                  'shrink-0 text-[12px] tabular-nums',
                  late.has(i) ? 'text-[var(--c-red)]' : 'text-fg-muted',
                )}
              >
                {time(i)}
              </span>
            </li>
          ))}
        </ul>
      </Tile>

      <Tile
        ws={ws}
        id="habits"
        note={day.habits.length ? `${day.habitsDone}/${day.habits.length}` : null}
        className="lg:col-span-4"
      >
        {!day.habits.length && !day.loading && <Empty>{t('noHabits')}</Empty>}
        <ul>
          {day.habits.slice(0, MAX).map((h) => {
            const on = h.checks.includes(day.today);
            return (
              <li key={h.id} className="flex min-h-9 items-center gap-2.5" data-testid="home-habit">
                <Tick
                  on={on}
                  label={t('done', { title: h.name })}
                  onClick={() => check.mutate({ id: h.id, day: day.today, done: !on })}
                />
                {h.icon && <PageIcon icon={h.icon} size={18} />}
                <span className={cn('truncate text-[14px]', on && 'text-fg-muted')}>{h.name}</span>
              </li>
            );
          })}
        </ul>
      </Tile>

      <Tile ws={ws} id="cards" className="lg:col-span-3">
        <div className="my-auto">
          <div className="text-[34px] font-bold leading-none tabular-nums">{day.cards}</div>
          <div className="mt-1 text-[13px] text-fg-muted">
            {t('cardsDue', { count: day.cards })}
          </div>
        </div>
        {day.cardStreak > 0 && (
          <div className="mt-2 flex items-center gap-1 text-[13px] font-medium text-[var(--c-orange)]">
            <Flame className="size-4" />
            {t('streak', { count: day.cardStreak })}
          </div>
        )}
      </Tile>
    </div>
  );
}
