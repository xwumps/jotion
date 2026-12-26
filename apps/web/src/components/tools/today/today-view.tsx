'use client';

import {
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  birthdaysBetween,
  concerns,
  dutiesOn,
  eventsOn,
  type DateValue,
  type PlannerItemDto,
  type TimetableDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Cake,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Palmtree,
  Plus,
  School,
  ListChecks,
  UsersRound,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import {
  DEFAULT_MINUTES,
  itemsOn,
  minutesOn,
  moveToDay,
  scheduleAt,
  SNAP_MINUTES,
  splitDay,
  weekNumber,
} from '@/lib/planner';
import { contactHref } from '@/lib/contacts';
import { familyHref } from '@/lib/family';
import { openQuickCapture } from '@/lib/quick-capture-store';
import { holidayOn, mergeLessons, schoolHours } from '@/lib/timetable';
import { RowPeek } from '../../database/row-peek';
import { addDays, localDay, weekStart } from '../../database/views/dates';
import { SchoolNow } from '../../school/school-cards';
import {
  clock,
  isBreakBlock,
  useNow,
  useSchoolFormat,
  useSchoolWeek,
} from '../../school/use-school';
import { IconButton } from '../../ui/icon-button';
import { useMe } from '../../app/providers';
import { useBirthdays } from '../contacts/use-contacts';
import { useFamily } from '../family/use-family';
import { ToolPage } from '../tool-page';
import { DateDialog } from './date-dialog';
import { DayTimeline, PX } from './day-timeline';
import { ItemRow, type ItemActions } from './item-row';
import { useChangeItems, usePlannerWeek } from './use-planner';

type SchoolWeek = { areaId: string; data: TimetableDto }[];
interface Preview {
  start: number;
  end: number;
  title: string;
}
const TRACKED = ['mousedown', 'mousemove', 'touchstart', 'touchmove'] as const;

/**
 * "Mein Tag": Aufgaben und Termine aus allen Datenbanken, To-dos mit Datum und der Schultag,
 * daneben eine Zeitleiste zum Einplanen; dazu die Woche im Überblick.
 */
export function TodayView({ ws }: { ws: string }) {
  const t = useTranslations('today');
  const fmt = useSchoolFormat();
  const today = localDay(useNow());
  // null: immer der heutige Tag, auch nach Mitternacht
  const [picked, setPicked] = useState<string | null>(null);
  const [mode, setMode] = useState<'day' | 'week'>('day');
  const day = picked ?? today;
  const monday = weekStart(day);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const pick = (d: string) => setPicked(d === today ? null : d);

  const planner = usePlannerWeek(ws, monday);
  const school = useSchoolWeek(ws, monday);
  const change = useChangeItems(ws);
  const [peek, setPeek] = useState<PlannerItemDto | null>(null);
  const [editing, setEditing] = useState<PlannerItemDto | null>(null);
  const items = planner.isPlaceholderData ? [] : (planner.data?.items ?? []);
  const overdue = planner.data?.overdue ?? [];

  /** Verschieben mit "Rückgängig", denn der Eintrag verschwindet oft aus der Ansicht */
  const move = (list: PlannerItemDto[], to: (i: PlannerItemDto) => DateValue, target: string) => {
    if (!list.length) return;
    const changes = list.map((item) => ({ item, date: to(item) }));
    change.mutate(changes);
    toast(t('moved', { count: list.length, day: fmt.relative(target, today) }), {
      action: {
        label: t('undo'),
        onClick: () =>
          change.mutate(
            changes.map(({ item, date }) => ({
              // To-dos: der Server kennt den Eintrag jetzt unter dem neuen Tag
              item: item.kind === 'todo' ? { ...item, day: date.start } : item,
              date: item.date,
            })),
          ),
      },
    });
  };
  const actions: ItemActions = {
    toggle: (item) => change.mutate([{ item, done: !item.done }]),
    move: (item, date) =>
      move([item], () => date, date.hasTime ? localDay(new Date(date.start)) : date.start),
    edit: setEditing,
    open: setPeek,
  };
  const moveTo = (item: PlannerItemDto, d: string) =>
    actions.move(item, moveToDay(item.date, item.day, d));

  // Ziehen: Finger oder Maus bestimmen Uhrzeit oder Tag
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const axis = useRef<{ el: HTMLElement; from: number; to: number } | null>(null);
  const pointer = useRef(0);
  const grab = useRef(0);
  const [dragged, setDragged] = useState<{ item: PlannerItemDto; onTimeline: boolean } | null>(
    null,
  );
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => {
    const track = (e: MouseEvent | TouchEvent) => {
      pointer.current = 'touches' in e ? (e.touches[0]?.clientY ?? 0) : e.clientY;
    };
    const opts = { passive: true, capture: true } as const;
    for (const type of TRACKED) window.addEventListener(type, track, opts);
    return () => {
      for (const type of TRACKED) window.removeEventListener(type, track, opts);
    };
  }, []);
  /** Uhrzeit unter dem Zeiger, auf Viertelstunden gerundet */
  const slot = (item: PlannerItemDto): Preview | null => {
    if (!axis.current) return null;
    const { el, from, to } = axis.current;
    const raw = from + (pointer.current - grab.current - el.getBoundingClientRect().top) / PX;
    const start = Math.min(
      to - SNAP_MINUTES,
      Math.max(from, Math.round(raw / SNAP_MINUTES) * SNAP_MINUTES),
    );
    const m = item.date.hasTime ? minutesOn(item, item.day) : null;
    return { start, end: start + (m ? m.end - m.start : DEFAULT_MINUTES), title: item.title };
  };
  const onDragStart = ({ active }: DragStartEvent) => {
    const { item, onTimeline = false } = active.data.current as {
      item: PlannerItemDto;
      onTimeline?: boolean;
    };
    const top = active.rect.current.initial?.top;
    grab.current = onTimeline && top !== undefined ? pointer.current - top : 0;
    setDragged({ item, onTimeline });
  };
  const endDrag = () => {
    setDragged(null);
    setPreview(null);
  };
  const onDragEnd = ({ over }: DragEndEvent) => {
    const item = dragged?.item;
    endDrag();
    if (!item || !over) return;
    const at = over.id === 'timeline' && item.kind === 'row' ? slot(item) : null;
    if (at) return change.mutate([{ item, date: scheduleAt(item.date, day, at.start) }]);
    const target = (over.data.current as { day?: string } | undefined)?.day ?? day;
    if (target !== item.day) moveTo(item, target);
  };

  const week = mode === 'week';
  const step = week ? 7 : 1;
  const heading = week
    ? `${fmt.day(monday, { day: 'numeric', month: 'short' })} – ${fmt.day(days[6]!, { day: 'numeric', month: 'short', year: 'numeric' })}`
    : fmt.day(day, { weekday: 'long', day: 'numeric', month: 'long' });
  const row = { ws, today, actions };

  return (
    <ToolPage ws={ws} id="today" wide>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={onDragStart}
        onDragMove={({ over }) =>
          // To-dos in Seiten haben nur ein Datum, keine Uhrzeit
          setPreview(
            over?.id === 'timeline' && dragged?.item.kind === 'row' ? slot(dragged.item) : null,
          )
        }
        onDragCancel={endDrag}
        onDragEnd={onDragEnd}
      >
        <div className="mx-auto w-full max-w-[1100px] px-4 pb-16 pt-2 sm:px-10">
          <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
            <h2
              className="mr-auto min-w-0 text-[22px] font-bold tracking-tight sm:text-[26px]"
              data-testid="today-heading"
              data-day={day}
            >
              {heading}
              <span className="ml-2 text-[13px] font-normal tracking-normal text-fg-subtle">
                {t('week', { number: weekNumber(monday) })}
              </span>
            </h2>
            <div className="flex rounded-lg bg-hover p-0.5" role="group" aria-label={t('mode')}>
              {(['day', 'week'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={cn(
                    'h-7 rounded-md px-2.5 text-[13px] touch:h-9',
                    mode === m ? 'bg-bg-elevated font-medium shadow-sm' : 'text-fg-muted',
                  )}
                  data-testid={`today-mode-${m}`}
                >
                  {t(`modes.${m}`)}
                </button>
              ))}
            </div>
            <div className="flex items-center">
              <IconButton
                aria-label={t(week ? 'previousWeek' : 'previousDay')}
                onClick={() => pick(addDays(day, -step))}
                data-testid="today-prev"
              >
                <ChevronLeft />
              </IconButton>
              <button
                type="button"
                onClick={() => setPicked(null)}
                className="h-7 rounded-md px-2 text-[13px] hover:bg-hover touch:h-9"
                data-testid="today-today"
              >
                {t('today')}
              </button>
              <IconButton
                aria-label={t(week ? 'nextWeek' : 'nextDay')}
                onClick={() => pick(addDays(day, step))}
                data-testid="today-next"
              >
                <ChevronRight />
              </IconButton>
            </div>
            <button
              type="button"
              onClick={() => openQuickCapture({ day: week ? today : day })}
              className="ml-1 flex h-8 items-center gap-1 rounded-lg bg-accent pl-2 pr-3 text-[13px] font-medium text-white hover:bg-accent-hover touch:h-9"
              data-testid="today-add"
            >
              <Plus className="size-4" />
              {t('add')}
            </button>
          </div>

          {week ? (
            <div className="mt-4" data-testid="today-week">
              {days.map((d) => {
                const { open, done } = splitDay(items, d);
                return (
                  <WeekDay
                    key={d}
                    day={d}
                    today={today}
                    onPick={() => {
                      pick(d);
                      setMode('day');
                    }}
                  >
                    <SchoolLine school={school} day={d} today={today} brief />
                    <Birthdays ws={ws} day={d} />
                    <FamilyLines ws={ws} day={d} from={days[0]!} today={today} />
                    <ul>
                      {[...open, ...done].map((i) => (
                        <ItemRow key={i.key} item={i} day={d} {...row} />
                      ))}
                    </ul>
                  </WeekDay>
                );
              })}
            </div>
          ) : (
            <>
              <div className="mt-3 grid grid-cols-7 gap-1">
                {days.map((d) => (
                  <DayTab
                    key={d}
                    day={d}
                    selected={d === day}
                    today={d === today}
                    count={splitDay(items, d).open.length}
                    onPick={() => pick(d)}
                  />
                ))}
              </div>
              <div className="mt-5 grid gap-x-8 gap-y-6 lg:grid-cols-2">
                <div className="min-w-0">
                  <SchoolLine school={school} day={day} today={today} />
                  <Birthdays ws={ws} day={day} />
                  <FamilyLines ws={ws} day={day} from={days[0]!} today={today} />
                  {planner.isLoading ? (
                    <div className="h-32 animate-pulse rounded-lg bg-hover" aria-busy="true" />
                  ) : (
                    <>
                      {day === today && overdue.length > 0 && (
                        <Section
                          title={t('overdue')}
                          testId="today-overdue"
                          action={
                            overdue.some((i) => i.canEdit) && (
                              <button
                                type="button"
                                onClick={() =>
                                  move(
                                    overdue.filter((i) => i.canEdit),
                                    (i) => moveToDay(i.date, i.day, today),
                                    today,
                                  )
                                }
                                className="h-7 rounded-md px-2 text-[12px] text-fg-muted hover:bg-hover touch:h-9"
                                data-testid="today-overdue-all"
                              >
                                {t('allToday')}
                              </button>
                            )
                          }
                        >
                          {overdue.map((i) => (
                            <ItemRow key={i.key} item={i} day={i.day} late {...row} />
                          ))}
                        </Section>
                      )}
                      <DayList items={items} day={day} {...row} />
                    </>
                  )}
                </div>
                <DayTimeline
                  ws={ws}
                  day={day}
                  today={today}
                  items={itemsOn(items, day)}
                  school={school}
                  axisRef={axis}
                  preview={preview}
                  onOpen={setPeek}
                />
              </div>
            </>
          )}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragged && !dragged.onTimeline && (
            <div
              className={cn(
                'w-fit max-w-[260px] truncate rounded-lg bg-bg-elevated px-3 py-2 text-[14px] shadow-popover',
                preview && 'opacity-0',
              )}
            >
              {dragged.item.title || t('untitled')}
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {editing && (
        <DateDialog
          item={editing}
          onClose={() => setEditing(null)}
          onSave={(date) => {
            actions.move(editing, date);
            setEditing(null);
          }}
        />
      )}
      {peek && (
        <RowPeek
          databaseId={peek.databaseId!}
          dataId={peek.databaseId!}
          rowId={peek.pageId}
          onClose={() => setPeek(null)}
        />
      )}
    </ToolPage>
  );
}

/** Ein Tag im Wochenstreifen, auch Ziel zum Verschieben */
function DayTab({
  day,
  selected,
  today,
  count,
  onPick,
}: {
  day: string;
  selected: boolean;
  today: boolean;
  count: number;
  onPick: () => void;
}) {
  const t = useTranslations('today');
  const fmt = useSchoolFormat();
  const { setNodeRef, isOver } = useDroppable({ id: `day|${day}`, data: { day } });
  return (
    <button
      ref={setNodeRef}
      type="button"
      aria-pressed={selected}
      aria-label={`${fmt.day(day, { weekday: 'long', day: 'numeric', month: 'long' })}, ${t('count', { count })}`}
      onClick={onPick}
      className={cn(
        'flex h-16 flex-col items-center justify-center rounded-xl text-[12px] leading-tight transition-colors',
        selected ? 'bg-hover text-fg' : 'text-fg-muted hover:bg-hover',
        today && 'text-accent',
        isOver && 'ring-2 ring-accent',
      )}
      data-testid="today-day"
      data-day={day}
    >
      {fmt.day(day, { weekday: 'short' })}
      <span className={cn('text-[17px]', selected || today ? 'font-semibold' : 'font-medium')}>
        {Number(day.slice(8))}
      </span>
      <span className="h-3.5 text-[11px] text-fg-subtle tabular-nums" data-testid="today-count">
        {count || ''}
      </span>
    </button>
  );
}

function Section({
  title,
  action,
  testId,
  children,
}: {
  title: string;
  action?: ReactNode;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section className="mb-5" data-testid={testId}>
      <div className="flex min-h-7 items-center justify-between pl-2">
        <h3 className="text-[13px] font-medium text-fg-subtle">{title}</h3>
        {action}
      </div>
      <ul className="mt-0.5">{children}</ul>
    </section>
  );
}

function DayList({
  items,
  day,
  ...row
}: {
  items: PlannerItemDto[];
  day: string;
  ws: string;
  today: string;
  actions: ItemActions;
}) {
  const t = useTranslations('today');
  const [showDone, setShowDone] = useState(false);
  const { open, done } = splitDay(items, day);
  return (
    <>
      <Section title={t('entries')} testId="today-list">
        {open.map((i) => (
          <ItemRow key={i.key} item={i} day={day} {...row} />
        ))}
        {!open.length && (
          <li className="px-2 py-3 text-[14px] text-fg-subtle" data-testid="today-empty">
            {t(done.length ? 'allDone' : 'empty')}
          </li>
        )}
      </Section>
      {done.length > 0 && (
        <section>
          <button
            type="button"
            aria-expanded={showDone}
            onClick={() => setShowDone(!showDone)}
            className="flex h-7 items-center gap-1 rounded-md px-2 text-[13px] text-fg-subtle hover:bg-hover touch:h-9"
            data-testid="today-show-done"
          >
            <ChevronDown
              className={cn('size-3.5 transition-transform', !showDone && '-rotate-90')}
            />
            {t('doneCount', { count: done.length })}
          </button>
          {showDone && (
            <ul data-testid="today-done">
              {done.map((i) => (
                <ItemRow key={i.key} item={i} day={day} {...row} />
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

/** Schule an einem Tag: heute, was gerade läuft, sonst Beginn und Schluss oder Ferien */
function SchoolLine({
  school,
  day,
  today,
  brief,
}: {
  school: SchoolWeek;
  day: string;
  today: string;
  brief?: boolean;
}) {
  const t = useTranslations('today');
  const fmt = useSchoolFormat();
  return school.map(({ areaId, data }) => {
    if (day === today && !brief)
      return (
        <div key={areaId} className="mb-4 rounded-lg bg-bg-sidebar px-3 py-2.5">
          <SchoolNow areaId={areaId} />
        </div>
      );
    const hours = schoolHours(
      mergeLessons(data.lessons.filter((l) => l.day === day)),
      isBreakBlock,
    );
    const free = hours ? undefined : holidayOn(day, data.holidays);
    if (!hours && !free) return null;
    const Icon = hours ? School : Palmtree;
    return (
      <p
        key={areaId}
        className={cn(
          'flex items-center gap-2 px-2 text-[13px] text-fg-muted',
          brief ? 'min-h-9' : 'mb-3',
        )}
        data-testid="today-school"
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        {hours
          ? t('school', { from: clock(hours.start), to: clock(hours.end) })
          : fmt.holiday(free!)}
      </p>
    );
  });
}

/** Wer an diesem Tag Geburtstag hat, aus der App Kontakte */
function Birthdays({ ws, day }: { ws: string; day: string }) {
  const t = useTranslations('calendarTool');
  const list = (useBirthdays(ws).data ?? []).flatMap((c) =>
    birthdaysBetween(c.birthday, day, day).map(({ age }) => ({ c, age })),
  );
  if (!list.length) return null;
  return (
    <ul className="mb-3">
      {list.map(({ c, age }) => (
        <li key={c.id}>
          <Link
            href={contactHref(ws, c.id)}
            className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-[14px] font-medium hover:bg-hover touch:min-h-11"
            data-testid="today-birthday"
          >
            <Cake className="size-4 shrink-0 text-[var(--c-pink)]" aria-hidden />
            <span className="truncate">
              {t(age === null ? 'birthdayOf' : 'turns', { name: c.name, age: age ?? 0 })}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Termine der Familie, die einen selbst angehen, und die eigenen Aufgaben im Haushalt */
function FamilyLines({
  ws,
  day,
  from,
  today,
}: {
  ws: string;
  day: string;
  /** Montag der gezeigten Woche: ein Abruf für alle Tage */
  from: string;
  today: string;
}) {
  const t = useTranslations('family');
  const me = useMe();
  const data = useFamily(ws, from, addDays(from, 6)).data;
  if (!data?.people.length) return null;
  const self = data.people.find((p) => p.userId === me.user.id);
  const events = eventsOn(data.events, day).filter((e) => !self || concerns(e, self.id));
  const open = dutiesOn(data.chores, data.checks, day, today).filter(
    (d) => self && d.personId === self.id && !d.doneBy,
  );
  if (!events.length && !open.length) return null;
  const line =
    'flex min-h-9 items-center gap-2 rounded-lg px-2 text-[14px] hover:bg-hover touch:min-h-11';
  return (
    <ul className="mb-3">
      {events.map((e) => {
        const others = data.people.filter((p) => e.personIds.includes(p.id) && p.id !== self?.id);
        return (
          <li key={e.id}>
            <Link href={familyHref(ws, day)} className={line} data-testid="today-family">
              <UsersRound className="size-4 shrink-0 text-[var(--c-orange)]" aria-hidden />
              {e.startTime && (
                <span className="shrink-0 tabular-nums text-fg-muted">{e.startTime}</span>
              )}
              <span className="min-w-0 truncate font-medium">{e.title}</span>
              {others.length > 0 && (
                <span className="min-w-0 truncate text-[13px] text-fg-muted">
                  {others.map((p) => p.name).join(', ')}
                </span>
              )}
            </Link>
          </li>
        );
      })}
      {open.length > 0 && (
        <li>
          <Link
            href={`${familyHref(ws)}?tab=chores`}
            className={line}
            data-testid="today-family-chores"
          >
            <ListChecks className="size-4 shrink-0 text-[var(--c-orange)]" aria-hidden />
            <span className="min-w-0 truncate">
              {t('yourChores', { list: open.map((d) => d.chore.title).join(', ') })}
            </span>
          </Link>
        </li>
      )}
    </ul>
  );
}

function WeekDay({
  day,
  today,
  onPick,
  children,
}: {
  day: string;
  today: string;
  onPick: () => void;
  children: ReactNode;
}) {
  const fmt = useSchoolFormat();
  const { setNodeRef, isOver } = useDroppable({ id: `week|${day}`, data: { day } });
  return (
    <section
      ref={setNodeRef}
      className={cn(
        'grid min-h-12 gap-x-4 border-t border-border py-1.5 sm:grid-cols-[120px_minmax(0,1fr)]',
        isOver && 'rounded-lg ring-2 ring-accent',
      )}
      data-testid="today-week-day"
      data-day={day}
    >
      <button
        type="button"
        onClick={onPick}
        className={cn(
          'h-9 rounded-md px-2 text-left text-[14px] hover:bg-hover',
          day === today
            ? 'font-semibold text-accent'
            : day < today
              ? 'text-fg-subtle'
              : 'font-medium',
        )}
      >
        {fmt.day(day, { weekday: 'short', day: 'numeric', month: 'short' })}
      </button>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
