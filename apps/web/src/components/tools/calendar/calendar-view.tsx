'use client';

import type { DateValue, PlannerItemDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ChevronLeft, ChevronRight, ListFilter, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type TouchEvent } from 'react';
import { toast } from 'sonner';
import { CALENDAR_VIEWS, lastDay, step, visibleDays, type CalendarViewId } from '@/lib/calendar';
import { setCalendarPrefs, useCalendarPrefs } from '@/lib/calendar-prefs';
import { contactHref } from '@/lib/contacts';
import { familyHref } from '@/lib/family';
import { isMod, isTyping } from '@/lib/keys';
import { atMinute, weekNumber, withDate } from '@/lib/planner';
import { minuteOf } from '@/lib/timetable';
import { useIsNarrow } from '@/lib/touch';
import { RowPeek } from '../../database/row-peek';
import { addDays, dayNum, localDay } from '../../database/views/dates';
import { useNow, useSchoolFormat, useSchoolRange } from '../../school/use-school';
import { IconButton } from '../../ui/icon-button';
import { Sheet } from '../../ui/sheet';
import { useBirthdays } from '../contacts/use-contacts';
import { useFamily } from '../family/use-family';
import { ToolPage } from '../tool-page';
import { AgendaList } from './agenda-list';
import { CalendarSidebar } from './calendar-sidebar';
import {
  birthdayEntries,
  BIRTHDAYS,
  FAMILY,
  familyEntries,
  calendarColors,
  calendarOf,
  DRAFT,
  draftEntry,
  holidayEntry,
  SCHOOL,
  SHARED,
  TODOS,
  type Entry,
} from './entries';
import { CreatePopup, EntryPopup } from './entry-popup';
import { MonthGrid } from './month-grid';
import { TimeGrid } from './time-grid';
import {
  useCalendarChange,
  useCalendarRange,
  useCreateEntry,
  useSaveEntry,
  useTrashEntry,
} from './use-calendar';
import { useCalendarDrag } from './use-calendar-drag';

type Popup =
  | { kind: 'entry'; item: PlannerItemDto; rect: DOMRect }
  | {
      kind: 'new';
      date: DateValue;
      title: string;
      /** Lage des Entwurfs; null, bis er gezeichnet ist */
      rect: DOMRect | null;
    };

const VIEW_KEYS: Record<string, CalendarViewId> = {
  m: 'month',
  w: 'week',
  t: 'day',
  d: 'day',
  l: 'list',
};

const never = () => () => undefined;

/**
 * Kalender über alle Datenbanken mit einem Datum, dazu Stundenplan und erwähnte Tage. Uhrzeit, Tag
 * und Bildschirmbreite kennt nur der Browser, deshalb zeichnet der Server nur den Rahmen.
 */
export function CalendarView({ ws }: { ws: string }) {
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return ready ? (
    <Calendar ws={ws} />
  ) : (
    <ToolPage ws={ws} id="calendar" wide>
      {null}
    </ToolPage>
  );
}

function Calendar({ ws }: { ws: string }) {
  const t = useTranslations('calendarTool');
  const fmt = useSchoolFormat();
  const narrow = useIsNarrow();
  const now = useNow();
  const today = localDay(now);
  const prefs = useCalendarPrefs(ws);
  const view = prefs.view ?? (narrow ? 'day' : 'week');
  // null: immer der heutige Tag, auch nach Mitternacht; ?day= kommt von der Startseite
  const asked = useSearchParams().get('day');
  const [picked, setPicked] = useState<string | null>(
    asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : null,
  );
  const day = picked ?? today;
  const days = useMemo(() => visibleDays(view, day, narrow), [view, day, narrow]);
  const from = days[0]!;
  const to = days[days.length - 1]!;

  const range = useCalendarRange(ws, from, to);
  const schoolOn = !prefs.hidden.includes(SCHOOL);
  const school = useSchoolRange(ws, from, to, schoolOn);
  const birthdays = useBirthdays(ws).data ?? [];
  const family = useFamily(ws, from, to).data;
  const router = useRouter();
  const change = useCalendarChange(ws);
  const save = useSaveEntry(ws);
  const create = useCreateEntry(ws, { database: t('ownCalendar'), date: t('dateColumn') });
  const { trash, restore } = useTrashEntry(ws);
  const [popup, setPopup] = useState<Popup | null>(null);
  const [peek, setPeek] = useState<PlannerItemDto | null>(null);
  const [sheet, setSheet] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  const calendars = useMemo(() => range.data?.calendars ?? [], [range.data]);
  const known = useMemo(() => new Set(calendars.map((c) => c.id)), [calendars]);
  const colorOf = calendarColors(calendars, prefs.colors);
  const writable = calendars.filter((c) => c.canEdit);
  const target =
    writable.find((c) => c.id === prefs.last) ??
    writable.find((c) => !c.tasks && !prefs.hidden.includes(c.id)) ??
    writable.find((c) => !prefs.hidden.includes(c.id)) ??
    writable[0] ??
    null;

  /** Neuen Eintrag an einer Stelle beginnen; das Fenster steht neben dem Entwurf */
  const startNew = (date: DateValue) => {
    setPopup({ kind: 'new', date, title: '', rect: null });
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>('[data-draft="true"]');
      const box = (el ?? stage.current)?.getBoundingClientRect();
      if (!box) return;
      const rect = el ? box : new DOMRect(box.x + box.width / 2 - 170, box.y + 40, 0, 0);
      setPopup((p) => (p?.kind === 'new' ? { ...p, rect } : p));
    });
  };
  const move = (item: PlannerItemDto, date: DateValue) => {
    change.mutate({ item, date });
    const moved = withDate(item, date);
    const day = fmt.relative(moved.day, today);
    toast(t('moved', { day }), {
      action: {
        label: t('undo'),
        // To-dos: der Server kennt den Eintrag jetzt unter dem neuen Tag
        onClick: () => change.mutate({ item: moved, date: item.date }),
      },
    });
  };
  const { drag, begin } = useCalendarDrag({
    scroller,
    onDrop: move,
    onCreate: startNew,
    onTap: ({ day, minute }) => {
      if (minute === null)
        return startNew({ start: day, end: null, hasTime: false, timeZone: null });
      const start = Math.min(23 * 60, Math.floor(minute / 30) * 30);
      startNew({
        start: atMinute(day, start),
        end: atMinute(day, start + 60),
        hasTime: true,
        timeZone: null,
      });
    },
  });
  const addNow = () => {
    const at = days.includes(today) ? today : from;
    const hour = Math.min(23, Math.floor(minuteOf(now.toISOString()) / 60) + 1) * 60;
    const start = at === today ? hour : 9 * 60;
    startNew({
      start: atMinute(at, start),
      end: atMinute(at, start + 60),
      hasTime: true,
      timeZone: null,
    });
  };

  // Alles, was gerade zu sehen ist; Gezogenes steht schon an der neuen Stelle
  const items = range.data?.items ?? [];
  const entries: Entry[] = items
    .map((i): Entry => {
      const calendar = calendarOf(i, known);
      const entry = { ...i, calendar, color: colorOf(calendar) };
      return drag?.entry?.key === i.key ? { ...entry, ...withDate(entry, drag.date) } : entry;
    })
    .filter((e) => !prefs.hidden.includes(e.calendar));
  if (schoolOn) {
    const free = new Map(
      school.plans
        .flatMap((p) => p.holidays)
        .filter((h) => h.end >= from && h.start <= to)
        .map((h) => [`${h.start}|${h.end}|${h.title}`, h]),
    );
    for (const h of free.values()) entries.push(holidayEntry(h, fmt.holiday(h), colorOf(SCHOOL)));
  }
  if (!prefs.hidden.includes(BIRTHDAYS))
    for (const c of birthdays)
      entries.push(
        ...birthdayEntries(
          c,
          from,
          to,
          (age) => t(age === null ? 'birthdayOf' : 'turns', { name: c.name, age: age ?? 0 }),
          t('birthdays'),
          colorOf(BIRTHDAYS),
        ),
      );
  if (family && !prefs.hidden.includes(FAMILY))
    entries.push(...familyEntries(family, from, to, t('family'), colorOf(FAMILY)));
  const draft = drag && !drag.entry ? drag.date : popup?.kind === 'new' ? popup.date : null;
  if (draft)
    entries.push(
      draftEntry(
        draft,
        popup?.kind === 'new' ? popup.title : '',
        target ? colorOf(target.id) : 'blue',
      ),
    );
  const marked = new Set<string>();
  for (const e of entries)
    if (!e.holiday && e.key !== DRAFT)
      for (let d = e.day < from ? from : e.day; d <= lastDay(e) && d <= to; d = addDays(d, 1))
        marked.add(d);

  // Blättern: die neue Ansicht gleitet kurz herein
  const slide = (dir: number) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    stage.current?.animate(
      [
        { opacity: 0.2, transform: `translateX(${dir * 28}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 190, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
    );
  };
  const goTo = (d: string) => {
    setPicked(d === today ? null : d);
    const diff = dayNum(d) - dayNum(day);
    if (diff && !(days.includes(d) && view !== 'day')) slide(Math.sign(diff));
  };
  const go = (n: 1 | -1) => goTo(step(view, day, n, narrow));
  const setView = (v: CalendarViewId) => setCalendarPrefs(ws, { view: v });
  const pickDay = (d: string) => {
    setPicked(d === today ? null : d);
    setView('day');
  };

  const keys = useRef({ go, goTo, setView, addNow, today });
  keys.current = { go, goTo, setView, addNow, today };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMod(e) || e.altKey || e.defaultPrevented || isTyping(e.target)) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      const k = keys.current;
      const key = e.key.toLowerCase();
      const next = VIEW_KEYS[key];
      if (next) k.setView(next);
      else if (key === 'arrowleft') k.go(-1);
      else if (key === 'arrowright') k.go(1);
      else if (key === 'h') k.goTo(k.today);
      else if (key === 'n') k.addNow();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Wischen auf dem Handy: blättern
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const p = e.touches[0]!;
    swipe.current = e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || drag || popup) return;
    const p = e.changedTouches[0]!;
    const dx = p.clientX - s.x;
    if (Math.abs(dx) > 60 && Math.abs(p.clientY - s.y) < 50) go(dx < 0 ? 1 : -1);
  };

  const heading =
    view === 'month'
      ? fmt.day(day, { month: 'long', year: 'numeric' })
      : view === 'day'
        ? fmt.day(day, {
            weekday: narrow ? 'short' : 'long',
            day: 'numeric',
            month: 'long',
            ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
          })
        : view === 'list' && narrow
          ? fmt.day(from, { weekday: 'short', day: 'numeric', month: 'long' })
          : fmt.range(from, to, {
              day: 'numeric',
              month: 'short',
              ...(!narrow && { year: 'numeric' }),
            });
  const extra = [
    ...(school.hasSchool ? [SCHOOL] : []),
    ...(items.some((i) => i.kind === 'todo') || prefs.hidden.includes(TODOS) ? [TODOS] : []),
    ...(items.some((i) => calendarOf(i, known) === SHARED) ? [SHARED] : []),
    ...(birthdays.length ? [BIRTHDAYS] : []),
    ...(family?.people.length ? [FAMILY] : []),
  ];
  const sidebar = (
    <CalendarSidebar
      ws={ws}
      days={view === 'month' || view === 'list' ? null : days}
      marked={marked}
      calendars={calendars}
      extra={extra}
      colorOf={colorOf}
      onPick={(d) => {
        goTo(d);
        setSheet(false);
      }}
    />
  );
  const open = popup?.kind === 'entry' ? entries.find((e) => e.key === popup.item.key) : null;
  const active = drag ? (drag.entry?.key ?? DRAFT) : null;
  const shared = {
    ws,
    days,
    today,
    entries,
    scroller,
    active,
    begin,
    onOpen: (e: Entry, rect: DOMRect) => {
      if (e.contactId) router.push(contactHref(ws, e.contactId));
      else if (e.familyDay) router.push(familyHref(ws, e.familyDay));
      else if (e.key !== DRAFT) setPopup({ kind: 'entry', item: e, rect });
    },
    onPickDay: pickDay,
  };
  const empty =
    !range.isLoading &&
    !calendars.length &&
    !items.length &&
    !school.hasSchool &&
    !birthdays.length;

  return (
    <ToolPage
      ws={ws}
      id="calendar"
      wide
      actions={
        <button
          type="button"
          onClick={addNow}
          className="flex h-8 items-center gap-1 rounded-lg bg-accent pl-2 pr-3 text-[13px] font-medium text-white hover:bg-accent-hover touch:h-9"
          data-testid="cal-add"
        >
          <Plus className="size-4" />
          {t('add')}
        </button>
      }
    >
      <div className="relative min-h-[440px] flex-1">
        <div className="absolute inset-0 flex">
          <aside className="hidden w-[252px] shrink-0 overflow-y-auto px-4 pb-6 pt-2 lg:block">
            {sidebar}
          </aside>
          <div className="flex min-w-0 flex-1 flex-col lg:border-l lg:border-border">
            <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 px-3 pb-2.5 pt-1 sm:px-5">
              <h2
                className="mr-auto min-w-0 truncate text-[20px] font-bold tracking-tight sm:text-[24px]"
                data-testid="cal-heading"
                data-day={day}
              >
                {heading}
                {(view === 'week' || view === 'day') && (
                  <span className="ml-2 text-[13px] font-normal tracking-normal text-fg-subtle max-sm:hidden">
                    {t('week', { number: weekNumber(from) })}
                  </span>
                )}
              </h2>
              <div className="flex items-center">
                <IconButton
                  aria-label={t('calendars')}
                  onClick={() => setSheet(true)}
                  className="lg:hidden"
                  data-testid="cal-sources"
                >
                  <ListFilter />
                </IconButton>
                <IconButton
                  aria-label={t('previous')}
                  onClick={() => go(-1)}
                  className="size-8"
                  data-testid="cal-prev"
                >
                  <ChevronLeft />
                </IconButton>
                <button
                  type="button"
                  onClick={() => goTo(today)}
                  className="h-8 rounded-lg border border-border px-2.5 text-[13px] font-medium hover:bg-hover touch:h-9"
                  data-testid="cal-today"
                >
                  {t('today')}
                </button>
                <IconButton
                  aria-label={t('next')}
                  onClick={() => go(1)}
                  className="size-8"
                  data-testid="cal-next"
                >
                  <ChevronRight />
                </IconButton>
              </div>
              <div
                className="flex rounded-lg bg-hover p-0.5 max-sm:w-full"
                role="group"
                aria-label={t('view')}
              >
                {CALENDAR_VIEWS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={view === v}
                    onClick={() => setView(v)}
                    title={t(`viewHints.${v}`)}
                    className={cn(
                      'h-7 rounded-md px-3 text-[13px] transition-colors max-sm:flex-1 touch:h-9',
                      view === v
                        ? 'bg-bg-elevated font-medium shadow-sm'
                        : 'text-fg-muted hover:text-fg',
                    )}
                    data-testid={`cal-view-${v}`}
                  >
                    {v === 'week' && narrow ? t('threeDays') : t(`views.${v}`)}
                  </button>
                ))}
              </div>
            </div>
            {view === 'day' && narrow && <DayStrip day={day} today={today} onPick={goTo} />}
            {(empty || range.data?.truncated) && (
              <p
                className="shrink-0 border-t border-border bg-[var(--cb-blue)] px-5 py-2 text-[13px]"
                data-testid="cal-hint"
              >
                {t(empty ? 'startHint' : 'truncated')}
              </p>
            )}
            <div
              ref={stage}
              className="min-h-0 flex-1 border-t border-border"
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
              aria-busy={range.isPlaceholderData || range.isLoading}
              data-testid="cal-stage"
              data-view={view}
            >
              {view === 'month' ? (
                <MonthGrid {...shared} month={day.slice(0, 7)} />
              ) : view === 'list' ? (
                <AgendaList
                  {...shared}
                  plans={school.plans}
                  loading={range.isLoading}
                  onToggle={(e) => change.mutate({ item: e, done: !e.done })}
                />
              ) : (
                <TimeGrid key={view} {...shared} plans={school.plans} />
              )}
            </div>
          </div>
        </div>
      </div>
      <Sheet open={sheet} onClose={() => setSheet(false)} label={t('calendars')} testId="cal-sheet">
        {sidebar}
      </Sheet>
      {popup?.kind === 'new' && popup.rect && (
        <CreatePopup
          rect={popup.rect}
          date={popup.date}
          calendars={writable}
          calendar={target?.id ?? null}
          color={target ? colorOf(target.id) : 'blue'}
          pending={create.isPending}
          onChange={(v) => setPopup({ ...popup, ...v })}
          onCalendar={(id) => id && setCalendarPrefs(ws, { last: id })}
          onSave={(v) =>
            create.mutate(
              { calendar: target, ...v },
              {
                onSuccess: ({ databaseId }) => {
                  // Ein ausgeblendeter Kalender würde den neuen Eintrag verschlucken
                  setCalendarPrefs(ws, {
                    last: databaseId,
                    hidden: prefs.hidden.filter((x) => x !== databaseId),
                  });
                  setPopup(null);
                },
              },
            )
          }
          onClose={() => setPopup(null)}
        />
      )}
      {popup?.kind === 'entry' && open && (
        <EntryPopup
          key={open.key}
          ws={ws}
          rect={popup.rect}
          entry={open}
          pending={save.isPending}
          onSave={(v) => save.mutate({ item: open, ...v }, { onSuccess: () => setPopup(null) })}
          onToggle={() => change.mutate({ item: open, done: !open.done })}
          onTrash={() => {
            setPopup(null);
            trash.mutate(open, {
              onSuccess: () =>
                toast(t('deleted', { title: open.title || t('untitled') }), {
                  action: { label: t('undo'), onClick: () => restore.mutate(open) },
                }),
            });
          }}
          onPeek={() => {
            setPeek(open);
            setPopup(null);
          }}
          onClose={() => setPopup(null)}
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

/** Wochentage zum Antippen über der Tagesansicht (Handy) */
function DayStrip({
  day,
  today,
  onPick,
}: {
  day: string;
  today: string;
  onPick: (day: string) => void;
}) {
  const fmt = useSchoolFormat();
  return (
    <div className="grid shrink-0 grid-cols-7 px-2 pb-1.5" data-testid="cal-strip">
      {visibleDays('week', day).map((d) => (
        <button
          key={d}
          type="button"
          aria-pressed={d === day}
          onClick={() => onPick(d)}
          aria-label={fmt.day(d, { weekday: 'long', day: 'numeric', month: 'long' })}
          className="flex flex-col items-center gap-0.5 text-[11px] text-fg-muted"
        >
          {fmt.day(d, { weekday: 'short' })}
          <span
            className={cn(
              'flex size-9 items-center justify-center rounded-full text-[16px] font-medium tabular-nums text-fg transition-colors',
              d === day
                ? d === today
                  ? 'bg-[var(--c-red)] text-white'
                  : 'bg-fg text-bg'
                : d === today && 'text-[var(--c-red)]',
            )}
          >
            {Number(d.slice(8))}
          </span>
        </button>
      ))}
    </div>
  );
}
