'use client';

import {
  HABIT_COLORS,
  HABIT_DAYS,
  habitStats,
  isoWeekday,
  type HabitColor,
  type HabitDto,
  type PageIcon as PageIconValue,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Check,
  Flame,
  MoreHorizontal,
  Pencil,
  Plus,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { IconPicker } from '../page/icon-picker';
import { PageIcon } from '../page/page-icon';
import { Dialog, DialogContent } from '../ui/dialog';
import { IconButton } from '../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';
import { ToolPage } from './tool-page';
import { localDay, useHabits } from './use-habits';

const WEEK = [1, 2, 3, 4, 5, 6, 7];
const tint = (color: HabitColor) => `var(--c-${color})`;
const primary =
  'flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 touch:h-10 [&_svg]:size-4';

/** Heute; wechselt um Mitternacht mit, wenn die Seite offen bleibt */
function useToday(): string {
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    const timer = setInterval(() => setToday(localDay()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}

/** Name des Wochentags (1 = Montag); der 5.1.1970 war ein Montag */
function useWeekday() {
  const locale = useLocale();
  return useMemo(() => {
    const make = (weekday: 'short' | 'long') => {
      const f = new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC' });
      return WEEK.map((d) => f.format(new Date(Date.UTC(1970, 0, 4 + d))).replace('.', ''));
    };
    return { short: make('short'), long: make('long') };
  }, [locale]);
}

export function HabitsView({ ws }: { ws: string }) {
  const t = useTranslations('habits');
  const locale = useLocale();
  const today = useToday();
  const names = useWeekday();
  const { query, check, create, update, remove, order } = useHabits(ws);
  const [editing, setEditing] = useState<HabitDto | 'new' | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const all = query.data ?? [];
  const active = all.filter((h) => !h.archived);
  const archived = all.filter((h) => h.archived);
  // `today` steht in den Abhängigkeiten, damit die Woche um Mitternacht weiterrückt
  const days = useMemo(() => (today ? WEEK.map((i) => localDay(i - 7)) : []), [today]);
  const due = active.filter((h) => h.weekdays.includes(isoWeekday(today)));
  const done = due.filter((h) => h.checks.includes(today)).length;
  const open = all.find((h) => h.id === detail);
  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(day));

  const move = (id: string, by: number) => {
    const ids = active.map((h) => h.id);
    const at = ids.indexOf(id);
    const to = at + by;
    if (to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to]!, ids[at]!];
    order.mutate([...ids, ...archived.map((h) => h.id)]);
  };

  const menu = (h: HabitDto) => (
    <Menu>
      <MenuTrigger asChild>
        <IconButton
          className="size-7"
          aria-label={t('menu', { name: h.name })}
          data-testid="habit-menu"
        >
          <MoreHorizontal />
        </IconButton>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem icon={Pencil} onSelect={() => setEditing(h)} data-testid="habit-edit">
          {t('edit')}
        </MenuItem>
        {!h.archived && active.length > 1 && (
          <>
            <MenuItem icon={ArrowUp} onSelect={() => move(h.id, -1)}>
              {t('up')}
            </MenuItem>
            <MenuItem icon={ArrowDown} onSelect={() => move(h.id, 1)}>
              {t('down')}
            </MenuItem>
          </>
        )}
        <MenuItem
          icon={h.archived ? ArchiveRestore : Archive}
          onSelect={() => update.mutate({ id: h.id, archived: !h.archived })}
          data-testid="habit-archive"
        >
          {t(h.archived ? 'resume' : 'pause')}
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          icon={Trash2}
          destructive
          onSelect={() =>
            window.confirm(t('removeConfirm', { name: h.name })) && remove.mutate(h.id)
          }
        >
          {t('remove')}
        </MenuItem>
      </MenuContent>
    </Menu>
  );

  return (
    <ToolPage
      ws={ws}
      id="habits"
      actions={
        active.length > 0 && (
          <button
            type="button"
            className={primary}
            onClick={() => setEditing('new')}
            data-testid="habit-new"
          >
            <Plus />
            {t('new')}
          </button>
        )
      }
    >
      {query.data && !active.length && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 pb-24 text-center">
          <p className="max-w-[360px] text-balance text-[15px] text-fg-muted">{t('empty')}</p>
          <button
            type="button"
            className={primary}
            onClick={() => setEditing('new')}
            data-testid="habit-new"
          >
            <Plus />
            {t('first')}
          </button>
        </div>
      )}
      {active.length > 0 && (
        <>
          <p className="mb-6 text-[15px] text-fg-muted" data-testid="habit-progress">
            {due.length ? t('progress', { done, total: due.length }) : t('nothingDue')}
          </p>
          <table className="w-full border-separate border-spacing-y-1 text-[15px]">
            <thead>
              <tr className="text-[12px] text-fg-subtle">
                <th className="text-left font-normal">
                  <span className="sr-only">{t('name')}</span>
                </th>
                {days.map((d, i) => (
                  <th
                    key={d}
                    className={cn(
                      'w-10 pb-1 text-center font-normal',
                      i < 3 && 'hidden sm:table-cell',
                      d === today && 'font-semibold text-fg',
                    )}
                  >
                    <span className="block">{names.short[isoWeekday(d) - 1]}</span>
                    <span className="block tabular-nums">{Number(d.slice(8))}</span>
                  </th>
                ))}
                <th className="w-14 font-normal" aria-label={t('streak')} />
                <th className="w-8" aria-label={t('actions')} />
              </tr>
            </thead>
            <tbody>
              {active.map((h) => {
                const stats = habitStats(h, today);
                return (
                  <tr key={h.id} data-testid="habit" data-name={h.name}>
                    <td className="max-w-0">
                      <button
                        type="button"
                        onClick={() => setDetail(h.id)}
                        className="flex h-10 w-full items-center gap-2 rounded-md px-1.5 text-left hover:bg-hover"
                        data-testid="habit-open"
                      >
                        {h.icon ? (
                          <PageIcon icon={h.icon} size={20} />
                        ) : (
                          <span
                            className="mx-1 size-3 shrink-0 rounded-full"
                            style={{ background: tint(h.color) }}
                          />
                        )}
                        <span className="truncate">{h.name}</span>
                      </button>
                    </td>
                    {days.map((d, i) => {
                      const on = h.checks.includes(d);
                      const planned = h.weekdays.includes(isoWeekday(d));
                      return (
                        <td key={d} className={cn('text-center', i < 3 && 'hidden sm:table-cell')}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            aria-label={`${h.name}, ${dayLabel(d)}`}
                            title={dayLabel(d)}
                            onClick={() => check.mutate({ id: h.id, day: d, done: !on })}
                            className={cn(
                              'mx-auto flex size-7 items-center justify-center rounded-full border-2 transition-transform active:scale-90 touch:size-9',
                              !on && (planned ? 'border-border' : 'border-transparent'),
                              !on && 'hover:bg-hover',
                            )}
                            style={
                              on ? { background: tint(h.color), borderColor: tint(h.color) } : {}
                            }
                            data-testid={d === today ? 'habit-today' : 'habit-day'}
                          >
                            {on ? (
                              <Check className="size-4 text-white" strokeWidth={3} />
                            ) : (
                              !planned && (
                                <span className="size-1 rounded-full bg-fg-subtle opacity-50" />
                              )
                            )}
                          </button>
                        </td>
                      );
                    })}
                    <td className="pl-2 text-right">
                      {stats.streak > 1 && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[13px] tabular-nums text-fg-muted"
                          title={t('streakDays', { days: stats.streak })}
                          data-testid="habit-streak"
                        >
                          <Flame className="size-4 text-[var(--c-orange)]" aria-hidden />
                          {stats.streak}
                        </span>
                      )}
                    </td>
                    <td className="text-right">{menu(h)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      {archived.length > 0 && (
        <details className="mt-10 text-[14px]" data-testid="habits-paused">
          <summary className="cursor-pointer text-fg-muted">
            {t('paused', { count: archived.length })}
          </summary>
          <ul className="mt-2">
            {archived.map((h) => (
              <li key={h.id} className="flex h-10 items-center gap-2 pl-4 text-fg-muted">
                <span className="min-w-0 flex-1 truncate">{h.name}</span>
                {menu(h)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {editing && (
        <HabitDialog
          ws={ws}
          habit={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(v) => {
            if (editing === 'new') create.mutate(v);
            else update.mutate({ id: editing.id, ...v });
            setEditing(null);
          }}
        />
      )}
      {open && (
        <HabitYear
          habit={open}
          today={today}
          onClose={() => setDetail(null)}
          onToggle={(day, on) => check.mutate({ id: open.id, day, done: on })}
        />
      )}
    </ToolPage>
  );
}

type HabitValues = Pick<HabitDto, 'name' | 'icon' | 'color' | 'weekdays'>;

function HabitDialog({
  ws,
  habit,
  onSave,
  onClose,
}: {
  ws: string;
  habit: HabitDto | null;
  onSave: (v: HabitValues) => void;
  onClose: () => void;
}) {
  const t = useTranslations('habits');
  const names = useWeekday();
  const [name, setName] = useState(habit?.name ?? '');
  const [icon, setIcon] = useState<PageIconValue | null>(habit?.icon ?? null);
  const [color, setColor] = useState<HabitColor>(habit?.color ?? 'green');
  const [weekdays, setWeekdays] = useState(habit?.weekdays ?? WEEK);
  const valid = name.trim() && weekdays.length;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t(habit ? 'edit' : 'newTitle')}>
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) onSave({ name: name.trim(), icon, color, weekdays: [...weekdays].sort() });
          }}
          className="flex flex-col gap-5"
        >
          <div className="flex items-center gap-2">
            <IconPicker workspaceId={ws} hasIcon={!!icon} onSelect={setIcon}>
              <button
                type="button"
                aria-label={t('icon')}
                className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border hover:bg-hover touch:size-11"
              >
                {icon ? (
                  <PageIcon icon={icon} size={20} />
                ) : (
                  <SmilePlus className="size-4 text-fg-subtle" />
                )}
              </button>
            </IconPicker>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              placeholder={t('namePlaceholder')}
              aria-label={t('name')}
              autoFocus
              className="h-9 w-full rounded-md border border-border bg-bg px-2.5 text-[15px] outline-none focus:border-accent touch:h-11 touch:text-[16px]"
              data-testid="habit-name"
            />
          </div>
          <fieldset>
            <legend className="mb-2 text-[13px] text-fg-muted">{t('weekdays')}</legend>
            <div className="flex gap-1.5">
              {WEEK.map((d) => {
                const on = weekdays.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    aria-label={names.long[d - 1]}
                    onClick={() => setWeekdays((w) => (on ? w.filter((x) => x !== d) : [...w, d]))}
                    className={cn(
                      'flex size-9 items-center justify-center rounded-full text-[13px] touch:size-11',
                      on ? 'bg-accent text-white' : 'bg-hover text-fg-muted',
                    )}
                    data-testid={`habit-weekday-${d}`}
                  >
                    {names.short[d - 1]}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-[13px] text-fg-muted">{t('color')}</legend>
            <div className="flex gap-2">
              {HABIT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={c === color}
                  aria-label={t(`colors.${c}`)}
                  onClick={() => setColor(c)}
                  className={cn(
                    'size-7 rounded-full touch:size-9',
                    c === color && 'ring-2 ring-fg ring-offset-2 ring-offset-[var(--bg-elevated)]',
                  )}
                  style={{ background: tint(c) }}
                />
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end">
            <button type="submit" className={primary} disabled={!valid} data-testid="habit-save">
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Jahresübersicht: eine Spalte je Woche, dazu Serie, beste Serie und Quote */
function HabitYear({
  habit,
  today,
  onClose,
  onToggle,
}: {
  habit: HabitDto;
  today: string;
  onClose: () => void;
  onToggle: (day: string, on: boolean) => void;
}) {
  const t = useTranslations('habits');
  const locale = useLocale();
  const stats = habitStats(habit, today);
  const done = new Set(habit.checks);
  // Bis Sonntag dieser Woche auffüllen, damit jede Spalte mit Montag beginnt
  const after = 7 - isoWeekday(today);
  const cells = Array.from({ length: HABIT_DAYS }, (_, i) => localDay(i + 1 + after - HABIT_DAYS));
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={habit.name} className="max-w-[820px]">
        <dl className="mb-5 grid grid-cols-3 gap-3 text-center" data-testid="habit-stats">
          {[
            [t('streak'), t('days', { days: stats.streak })],
            [t('best'), t('days', { days: stats.best })],
            [t('rate'), stats.rate === null ? '-' : `${Math.round(stats.rate * 100)} %`],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse rounded-xl bg-hover px-2 py-3">
              <dt className="text-[12px] text-fg-muted">{label}</dt>
              <dd className="text-[20px] font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {/* Von rechts nach links gerollt: der heutige Tag ist gleich zu sehen */}
        <div className="flex flex-row-reverse overflow-x-auto pb-2">
          <div
            className="grid shrink-0 grid-flow-col gap-[3px]"
            style={{ gridTemplateRows: '16px repeat(7, 12px)' }}
          >
            {cells.flatMap((day, i) => {
              const on = done.has(day);
              const future = day > today;
              const cell = (
                <button
                  key={day}
                  type="button"
                  tabIndex={-1}
                  disabled={future}
                  title={date.format(new Date(day))}
                  aria-label={date.format(new Date(day))}
                  aria-pressed={on}
                  onClick={() => onToggle(day, !on)}
                  className={cn('size-3 rounded-[3px]', future ? 'invisible' : !on && 'bg-active')}
                  style={on ? { background: tint(habit.color) } : {}}
                />
              );
              if (i % 7) return [cell];
              const starts = Number(day.slice(8)) <= 7;
              return [
                <span key={`m-${day}`} className="w-3 whitespace-nowrap text-[10px] text-fg-subtle">
                  {starts ? month.format(new Date(day)) : ''}
                </span>,
                cell,
              ];
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
