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
} from '@dnd-kit/core';
import type { DateValue, TaskDto, TaskTagDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  CalendarClock,
  CalendarRange,
  CheckCheck,
  CircleCheckBig,
  Flame,
  Inbox,
  ListChecks,
  Search,
  SlidersHorizontal,
  SquareCheckBig,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { pageHref } from '@/lib/format';
import { isMod, isTyping } from '@/lib/keys';
import { optionStrong } from '@/lib/option-colors';
import {
  canSchedule,
  canUnschedule,
  groupTasks,
  listOf,
  matches,
  nextDays,
  NO_FILTER,
  sortTasks,
  sourceOf,
  TASK_GROUPS,
  TASK_LISTS,
  taskDateOn,
  TODO_SOURCE,
  withTaskDate,
  type TaskGroup,
  type TaskGroupBy,
  type TaskListId,
} from '@/lib/tasks';
import { RowPeek } from '../../database/row-peek';
import { localDay } from '../../database/views/dates';
import { useNow, useSchoolFormat } from '../../school/use-school';
import { IconButton } from '../../ui/icon-button';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import { Select } from '../../ui/select';
import { ToolPage } from '../tool-page';
import { SchedulePopover } from './schedule-popover';
import { TaskComposer } from './task-composer';
import { TaskRow } from './task-row';
import { useChangeTasks, useTasks } from './use-tasks';

const LISTS: Record<TaskListId, { icon: LucideIcon; color: string }> = {
  inbox: { icon: Inbox, color: 'blue' },
  today: { icon: Sun, color: 'yellow' },
  upcoming: { icon: CalendarRange, color: 'purple' },
  overdue: { icon: Flame, color: 'red' },
  done: { icon: CircleCheckBig, color: 'green' },
};
/** So viele Zeilen stehen sofort da */
const PAGE = 150;
/** Haken und Verschwinden einer Zeile */
const LEAVE_MS = 900;

/** Zentrale für alle Aufgaben aus allen Datenbanken und To-dos mit Datum */
export function TasksView({ ws }: { ws: string }) {
  const t = useTranslations('tasksTool');
  const fmt = useSchoolFormat();
  const router = useRouter();
  const today = localDay(useNow());
  const [list, setListState] = useState<TaskListId>('today');
  const [groupBy, setGroupBy] = useState<Partial<Record<TaskListId, TaskGroupBy>>>({});
  const [filter, setFilter] = useState(NO_FILTER);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [peek, setPeek] = useState<TaskDto | null>(null);
  const [schedule, setSchedule] = useState<{ tasks: TaskDto[]; rect: DOMRect } | null>(null);
  const [dragged, setDragged] = useState<TaskDto | null>(null);
  /** Gerade abgehakt: bleibt mit Haken stehen, bis die Zeile verschwunden ist */
  const [leaving, setLeaving] = useState<ReadonlyMap<string, TaskDto>>(new Map());
  const input = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const open = useTasks(ws, 'open');
  const finished = useTasks(ws, 'done', list === 'done');
  const change = useChangeTasks(ws);
  const query = list === 'done' ? finished : open;
  const openTasks = useMemo(() => open.data?.tasks ?? [], [open.data]);

  const setList = (id: TaskListId) => {
    setListState(id);
    setSelected(new Set());
    setSelecting(false);
    setCursor(null);
    setLimit(PAGE);
  };

  const counts = useMemo(() => {
    const out: Record<TaskListId, number> = {
      inbox: 0,
      today: 0,
      upcoming: 0,
      overdue: 0,
      done: 0,
    };
    for (const x of openTasks) out[listOf(x, today)]++;
    return out;
  }, [openTasks, today]);
  const sources = useMemo(() => {
    const out = new Map<string, { id: string; name: string; count: number }>();
    for (const x of openTasks) {
      const id = sourceOf(x);
      const s = out.get(id) ?? {
        id,
        name: id === TODO_SOURCE ? t('todos') : x.source || t('untitled'),
        count: 0,
      };
      s.count++;
      out.set(id, s);
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [openTasks, t]);
  const { tags, priorities } = useMemo(() => {
    const tags = new Map<string, TaskTagDto>();
    const priorities = new Map<number, TaskTagDto>();
    for (const x of [...openTasks, ...(finished.data?.tasks ?? [])]) {
      for (const tag of x.tags) if (!tags.has(tag.name)) tags.set(tag.name, tag);
      if (x.priority && !priorities.has(x.priority.rank))
        priorities.set(x.priority.rank, x.priority);
    }
    return {
      tags: [...tags.values()].sort((a, b) => a.name.localeCompare(b.name)),
      priorities: [...priorities].sort((a, b) => a[0] - b[0]),
    };
  }, [openTasks, finished.data]);

  const by = groupBy[list] ?? (list === 'upcoming' || list === 'done' ? 'day' : 'none');
  const filtering = Boolean(
    filter.query.trim() || filter.source || filter.tag || filter.priority !== null,
  );
  const source = list === 'done' ? (finished.data?.tasks ?? []) : openTasks;
  const held = [...leaving.values()];
  const shown = sortTasks(
    [
      ...source.filter((x) => !leaving.has(x.key) && listOf(x, today) === list),
      ...held.filter((x) => listOf(x, today) === list),
    ].filter((x) => matches(x, filter)),
    list,
  );
  const groups = groupTasks(shown.slice(0, limit), by, {
    done: list === 'done',
    days: list === 'upcoming' && !filter.query.trim() ? nextDays(today) : [],
  });
  const visible = groups.flatMap((g) => g.tasks);
  const chosen = visible.filter((x) => selected.has(x.key));

  /* ------------------------------------------------ Ändern */

  const toggle = (tasks: TaskDto[]) => {
    const can = tasks.filter((x) => x.canCheck && !leaving.has(x.key));
    if (!can.length) return;
    const done = !can[0]!.done;
    const changes = can.filter((x) => x.done !== done).map((item) => ({ item, done }));
    setLeaving((m) => new Map([...m, ...changes.map((c) => [c.item.key, c.item] as const)]));
    setTimeout(
      () =>
        setLeaving((m) => {
          const next = new Map(m);
          for (const c of changes) next.delete(c.item.key);
          return next;
        }),
      LEAVE_MS,
    );
    change.mutate(changes);
    setSelected(new Set());
    toast(
      t(done ? 'completed' : 'reopened', {
        count: changes.length,
        title: changes[0]!.item.title || t('untitled'),
      }),
      {
        action: {
          label: t('undo'),
          onClick: () => {
            setLeaving(new Map());
            change.mutate(changes.map(({ item }) => ({ item: { ...item, done }, done: !done })));
          },
        },
      },
    );
  };
  const move = (tasks: TaskDto[], day: string | null) => {
    const changes = tasks
      .filter((x) => (day ? canSchedule(x) && x.day !== day : canUnschedule(x) && x.day !== null))
      .map((item): { item: TaskDto; date: DateValue | null } => ({
        item,
        date: day ? taskDateOn(item, day) : null,
      }));
    if (!changes.length) {
      if (tasks.some((x) => !canSchedule(x))) toast(t('noDateColumn'));
      return;
    }
    change.mutate(changes);
    setSelected(new Set());
    toast(
      day
        ? t('moved', { count: changes.length, day: fmt.relative(day, today) })
        : t('unscheduled', { count: changes.length }),
      {
        action: {
          label: t('undo'),
          onClick: () =>
            change.mutate(
              // To-dos: der Server kennt den Eintrag jetzt unter dem neuen Tag
              changes.map(({ item, date }) => ({
                item: withTaskDate(item, date),
                date: item.date,
              })),
            ),
        },
      },
    );
  };
  const openTask = (x: TaskDto) => {
    setCursor(x.key);
    if (x.kind === 'todo')
      router.push(`${pageHref(ws, x.pageId)}#${encodeURIComponent(x.blockId!)}`);
    else setPeek(x);
  };
  const select = (x: TaskDto, range: boolean) => {
    const next = new Set(selected);
    const from = visible.findIndex((v) => v.key === cursor);
    const to = visible.findIndex((v) => v.key === x.key);
    if (range && from >= 0)
      for (const v of visible.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(v.key);
    else if (next.has(x.key)) next.delete(x.key);
    else next.add(x.key);
    setSelected(next);
    setCursor(x.key);
  };

  /* ------------------------------------------------ Tastatur */

  const onKey = (e: KeyboardEvent) => {
    if (isMod(e) || e.altKey || e.defaultPrevented || isTyping(e.target)) return;
    if (document.querySelector('[role="dialog"], [role="menu"]')) return;
    const at = visible.findIndex((x) => x.key === cursor);
    const current = visible[at];
    const onButton = (e.target as HTMLElement | null)?.closest('button, a');
    const targets = chosen.length ? chosen : current ? [current] : [];
    const key = e.key.toLowerCase();
    if (key === 'arrowdown' || key === 'arrowup') {
      const next = visible[at < 0 ? 0 : at + (key === 'arrowdown' ? 1 : -1)];
      if (next) setCursor(next.key);
    } else if (key === 'x' && current) select(current, false);
    else if (key === 'd' && targets.length) {
      const el = document.querySelector('[data-cursor="true"]');
      setSchedule({
        tasks: targets,
        rect: el?.getBoundingClientRect() ?? new DOMRect(window.innerWidth / 2, 200, 0, 0),
      });
    } else if (key === ' ' && targets.length && !onButton) toggle(targets);
    else if (key === 'enter' && current && !onButton) openTask(current);
    else if (key === 'escape' && selected.size) setSelected(new Set());
    else if (key === 'n') input.current?.focus();
    else if (key === '/') search.current?.focus();
    else return;
    e.preventDefault();
  };
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const handle = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const moving = dragged && selected.has(dragged.key) ? chosen : dragged ? [dragged] : [];

  const meta = LISTS[list];
  const activeFilters = Number(filter.tag !== null) + Number(filter.priority !== null);
  return (
    <ToolPage ws={ws} id="tasks" wide>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={(e) => setDragged((e.active.data.current as { task: TaskDto }).task)}
        onDragCancel={() => setDragged(null)}
        onDragEnd={({ over }) => {
          const data = over?.data.current as { day: string | null } | undefined;
          if (data) move(moving, data.day);
          setDragged(null);
        }}
      >
        <div className="mx-auto flex w-full max-w-[1120px] flex-1 gap-8 px-4 pb-28 pt-2 sm:px-10">
          <nav className="hidden w-[224px] shrink-0 md:block" aria-label={t('lists')}>
            <ul className="flex flex-col gap-0.5">
              {TASK_LISTS.map((id) => (
                <ListButton
                  key={id}
                  id={id}
                  count={id === 'done' ? null : counts[id]}
                  active={list === id}
                  drop={id === 'today' ? { day: today } : id === 'inbox' ? { day: null } : null}
                  onPick={() => setList(id)}
                />
              ))}
            </ul>
            {sources.length > 0 && (
              <>
                <h3 className="mt-6 px-2.5 text-[12px] font-medium text-fg-subtle">
                  {t('databases')}
                </h3>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {sources.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        aria-pressed={filter.source === s.id}
                        onClick={() =>
                          setFilter({ ...filter, source: filter.source === s.id ? null : s.id })
                        }
                        className={cn(
                          'flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px]',
                          filter.source === s.id
                            ? 'bg-active font-medium'
                            : 'text-fg-muted hover:bg-hover',
                        )}
                        data-testid="tasks-source"
                        data-title={s.name}
                      >
                        <span className="min-w-0 flex-1 truncate">{s.name}</span>
                        <span className="text-[12px] text-fg-subtle tabular-nums">{s.count}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </nav>

          <div className="min-w-0 flex-1">
            <div
              className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:hidden"
              data-testid="tasks-chips"
            >
              {TASK_LISTS.map((id) => {
                const { icon: Icon, color } = LISTS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={list === id}
                    onClick={() => setList(id)}
                    className={cn(
                      'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[14px] transition-colors',
                      list === id
                        ? 'border-transparent font-medium'
                        : 'border-border text-fg-muted',
                    )}
                    style={list === id ? { background: `var(--cb-${color})` } : undefined}
                    data-testid={`tasks-chip-${id}`}
                  >
                    <Icon className="size-4" style={{ color: `var(--c-${color})` }} />
                    {t(`list.${id}`)}
                    {id !== 'done' && counts[id] > 0 && (
                      <span className="text-[12px] text-fg-subtle tabular-nums">{counts[id]}</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
              <span
                className="flex size-10 shrink-0 items-center justify-center rounded-xl"
                style={{ background: `var(--cb-${meta.color})`, color: `var(--c-${meta.color})` }}
              >
                <meta.icon className="size-[22px]" />
              </span>
              <div className="ml-1 mr-auto min-w-0">
                <h2
                  className="text-[22px] font-bold leading-7 tracking-tight sm:text-[26px]"
                  data-testid="tasks-heading"
                  data-list={list}
                >
                  {t(`list.${list}`)}
                </h2>
                <p className="text-[12px] text-fg-subtle">
                  {list === 'today'
                    ? fmt.day(today, { weekday: 'long', day: 'numeric', month: 'long' })
                    : t(`about.${list}`)}
                </p>
              </div>
              <div className="flex h-8 items-center gap-1.5 rounded-lg bg-hover px-2 max-sm:order-1 max-sm:w-full touch:h-10">
                <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                <input
                  ref={search}
                  value={filter.query}
                  onChange={(e) => setFilter({ ...filter, query: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key !== 'Escape') return;
                    setFilter({ ...filter, query: '' });
                    e.currentTarget.blur();
                  }}
                  placeholder={t('search')}
                  aria-label={t('search')}
                  className="w-full min-w-0 bg-transparent text-[13px] outline-none placeholder:text-fg-subtle sm:w-[130px] touch:text-[16px]"
                  data-testid="tasks-search"
                />
              </div>
              <Popover>
                <PopoverTrigger asChild>
                  <IconButton
                    aria-label={t('options')}
                    className={cn('size-8', activeFilters > 0 && 'bg-hover text-accent')}
                    data-testid="tasks-options"
                  >
                    <SlidersHorizontal />
                  </IconButton>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-[270px] p-3 text-[13px]">
                  <Option label={t('groupBy')}>
                    <Select
                      value={by}
                      onChange={(e) =>
                        setGroupBy({ ...groupBy, [list]: e.target.value as TaskGroupBy })
                      }
                      aria-label={t('groupBy')}
                      className="h-8 w-full rounded-lg border border-border bg-bg px-2 text-[13px]"
                      data-testid="tasks-group"
                    >
                      {TASK_GROUPS.map((g) => (
                        <option key={g} value={g}>
                          {t(`group.${g}`)}
                        </option>
                      ))}
                    </Select>
                  </Option>
                  {/* Auf dem Handy fehlt die Leiste mit den Datenbanken */}
                  <div className="md:hidden">
                    <Option label={t('database')}>
                      <Select
                        value={filter.source ?? ''}
                        onChange={(e) => setFilter({ ...filter, source: e.target.value || null })}
                        aria-label={t('database')}
                        className="h-8 w-full rounded-lg border border-border bg-bg px-2 text-[13px]"
                      >
                        <option value="">{t('allDatabases')}</option>
                        {sources.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </Select>
                    </Option>
                  </div>
                  {priorities.length > 0 && (
                    <Option label={t('priority')}>
                      <div className="flex flex-wrap gap-1.5">
                        {priorities.map(([rank, p]) => (
                          <FilterChip
                            key={rank}
                            tag={p}
                            on={filter.priority === rank}
                            testId="tasks-filter-priority"
                            onClick={() =>
                              setFilter({
                                ...filter,
                                priority: filter.priority === rank ? null : rank,
                              })
                            }
                          />
                        ))}
                      </div>
                    </Option>
                  )}
                  {tags.length > 0 && (
                    <Option label={t('tag')}>
                      <div className="flex max-h-[180px] flex-wrap gap-1.5 overflow-y-auto">
                        {tags.map((x) => (
                          <FilterChip
                            key={x.name}
                            tag={x}
                            on={filter.tag === x.name}
                            testId="tasks-filter-tag"
                            onClick={() =>
                              setFilter({ ...filter, tag: filter.tag === x.name ? null : x.name })
                            }
                          />
                        ))}
                      </div>
                    </Option>
                  )}
                </PopoverContent>
              </Popover>
              <IconButton
                aria-label={t('selectMode')}
                aria-pressed={selecting}
                onClick={() => {
                  setSelecting(!selecting);
                  if (selecting) setSelected(new Set());
                }}
                className={cn('size-8', selecting && 'bg-hover text-accent')}
                data-testid="tasks-select-mode"
              >
                <SquareCheckBig />
              </IconButton>
            </div>

            {filtering && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px] text-fg-muted">
                {t('found', { count: shown.length })}
                {filter.source && <Chip>{sources.find((s) => s.id === filter.source)?.name}</Chip>}
                {filter.tag && <Chip>{filter.tag}</Chip>}
                {filter.priority !== null && (
                  <Chip>{priorities.find(([r]) => r === filter.priority)?.[1].name}</Chip>
                )}
                <button
                  type="button"
                  onClick={() => setFilter(NO_FILTER)}
                  className="h-6 rounded-md px-1.5 text-accent hover:bg-hover touch:h-9"
                  data-testid="tasks-reset"
                >
                  {t('reset')}
                </button>
              </div>
            )}

            {list !== 'done' && list !== 'overdue' && (
              <div className="mt-4">
                <TaskComposer
                  ws={ws}
                  day={
                    list === 'today'
                      ? today
                      : list === 'upcoming'
                        ? nextDays(today, 1)[0]
                        : undefined
                  }
                  inputRef={input}
                />
              </div>
            )}

            {list === 'today' && counts.overdue > 0 && !filtering && (
              <div
                className="mt-3 flex items-center gap-2 rounded-xl bg-[var(--cb-red)] py-1.5 pl-3 pr-1.5 text-[13px]"
                data-testid="tasks-late"
              >
                <Flame className="size-4 shrink-0 text-[var(--c-red)]" aria-hidden />
                <button
                  type="button"
                  onClick={() => setList('overdue')}
                  className="mr-auto truncate py-1 text-left hover:underline"
                >
                  {t('late', { count: counts.overdue })}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    move(
                      openTasks.filter((x) => listOf(x, today) === 'overdue'),
                      today,
                    )
                  }
                  className="h-7 shrink-0 rounded-lg px-2.5 font-medium text-[var(--c-red)] hover:bg-hover touch:h-9"
                  data-testid="tasks-late-all"
                >
                  {t('allToday')}
                </button>
              </div>
            )}

            <div className="mt-3" data-testid="tasks-list" aria-busy={query.isLoading}>
              {query.isLoading ? (
                <div className="flex flex-col gap-2 pt-1">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-11 animate-pulse rounded-lg bg-hover" />
                  ))}
                </div>
              ) : !visible.length && !groups.length ? (
                <Empty list={list} filtering={filtering} />
              ) : (
                groups.map((g) => (
                  <Group key={g.id} group={g} by={by} today={today} done={list === 'done'}>
                    {g.tasks.map((x) => (
                      <div key={x.key} data-cursor={cursor === x.key || undefined}>
                        <TaskRow
                          task={x}
                          today={today}
                          showDay={by !== 'day' && list !== 'today'}
                          showSource={by !== 'database'}
                          done={leaving.has(x.key) ? !x.done : x.done}
                          leaving={leaving.has(x.key)}
                          selected={selected.has(x.key)}
                          selecting={selecting || selected.size > 0}
                          cursor={cursor === x.key}
                          onToggle={() => toggle([x])}
                          onSelect={(e) => select(x, e.shiftKey)}
                          onOpen={() => openTask(x)}
                          onSchedule={(rect) => setSchedule({ tasks: [x], rect })}
                        />
                      </div>
                    ))}
                  </Group>
                ))
              )}
              {shown.length > limit && (
                <button
                  type="button"
                  onClick={() => setLimit(limit + PAGE)}
                  className="mt-3 h-9 w-full rounded-lg border border-border text-[13px] text-fg-muted hover:bg-hover"
                  data-testid="tasks-more"
                >
                  {t('more', { count: shown.length - limit })}
                </button>
              )}
              {query.data?.truncated && (
                <p className="mt-4 text-center text-[12px] text-fg-subtle">
                  {t(list === 'done' ? 'truncatedDone' : 'truncated')}
                </p>
              )}
            </div>
            {visible.length > 0 && (
              <p className="mt-8 hidden text-center text-[12px] text-fg-subtle md:block touch:hidden">
                {t('keys')}
              </p>
            )}
          </div>
        </div>

        {selected.size > 0 && (
          <div
            className="fixed bottom-[calc(88px+env(safe-area-inset-bottom))] left-1/2 z-30 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-1 rounded-2xl border border-transparent bg-bg-elevated p-1.5 shadow-popover"
            role="toolbar"
            aria-label={t('selectedCount', { count: chosen.length })}
            data-testid="tasks-bulk"
          >
            <span className="whitespace-nowrap pl-2.5 pr-1.5 text-[13px] font-medium tabular-nums">
              {t('selectedCount', { count: chosen.length })}
            </span>
            {list !== 'done' && (
              <>
                <BulkButton
                  icon={Sun}
                  label={t('schedule.today')}
                  onClick={() => move(chosen, today)}
                  testId="tasks-bulk-today"
                />
                <BulkButton
                  icon={CalendarClock}
                  label={t('schedule.title')}
                  onClick={(rect) => setSchedule({ tasks: chosen, rect })}
                  testId="tasks-bulk-date"
                />
              </>
            )}
            <BulkButton
              icon={CheckCheck}
              label={t(list === 'done' ? 'reopen' : 'complete')}
              onClick={() => toggle(chosen)}
              testId="tasks-bulk-done"
            />
            <IconButton
              aria-label={t('clear')}
              onClick={() => setSelected(new Set())}
              className="size-8"
              data-testid="tasks-bulk-clear"
            >
              <X />
            </IconButton>
          </div>
        )}
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <div className="flex w-fit max-w-[280px] items-center gap-2 rounded-lg bg-bg-elevated px-3 py-2 text-[14px] shadow-popover">
              <ListChecks className="size-4 shrink-0 text-accent" />
              <span className="truncate">
                {moving.length > 1
                  ? t('selectedCount', { count: moving.length })
                  : dragged.title || t('untitled')}
              </span>
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {schedule && (
        <SchedulePopover
          rect={schedule.rect}
          today={today}
          value={schedule.tasks.length === 1 ? schedule.tasks[0]!.day : null}
          removable={schedule.tasks.some((x) => x.day !== null && canUnschedule(x))}
          onPick={(day) => {
            move(schedule.tasks, day);
            setSchedule(null);
          }}
          onClose={() => setSchedule(null)}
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

/** Liste links; "Heute" und "Eingang" nehmen gezogene Aufgaben auf */
function ListButton({
  id,
  count,
  active,
  drop,
  onPick,
}: {
  id: TaskListId;
  count: number | null;
  active: boolean;
  drop: { day: string | null } | null;
  onPick: () => void;
}) {
  const t = useTranslations('tasksTool');
  const { icon: Icon, color } = LISTS[id];
  const { setNodeRef, isOver } = useDroppable({
    id: `list|${id}`,
    data: drop ?? undefined,
    disabled: !drop,
  });
  return (
    <li ref={setNodeRef}>
      <button
        type="button"
        aria-pressed={active}
        onClick={onPick}
        className={cn(
          'flex h-10 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[14px] transition-colors',
          active ? 'bg-hover font-semibold' : 'hover:bg-hover',
          isOver && 'shadow-[inset_0_0_0_2px_var(--accent)]',
        )}
        data-testid={`tasks-list-${id}`}
      >
        <span
          className="flex size-6 shrink-0 items-center justify-center rounded-lg"
          style={{ background: `var(--cb-${color})`, color: `var(--c-${color})` }}
        >
          <Icon className="size-[15px]" />
        </span>
        <span className="min-w-0 flex-1 truncate">{t(`list.${id}`)}</span>
        {count !== null && count > 0 && (
          <span
            className={cn(
              'text-[12px] font-medium tabular-nums',
              id === 'overdue' ? 'text-[var(--c-red)]' : 'text-fg-subtle',
            )}
            data-testid={`tasks-count-${id}`}
          >
            {count}
          </span>
        )}
      </button>
    </li>
  );
}

function Group({
  group: g,
  by,
  today,
  done,
  children,
}: {
  group: TaskGroup;
  by: TaskGroupBy;
  today: string;
  done: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('tasksTool');
  const fmt = useSchoolFormat();
  const target = by === 'day' && !done && g.day !== null;
  const { setNodeRef, isOver } = useDroppable({
    id: `group|${g.id}`,
    data: { day: g.day },
    disabled: !target,
  });
  const relative = g.day ? fmt.relative(g.day, today) : '';
  // Heute, morgen und gestern haben einen Namen, sonst Wochentag und Datum
  const near = g.day && Math.abs(Date.parse(g.day) - Date.parse(today)) <= 86_400_000;
  return (
    <section
      ref={setNodeRef}
      className={cn(
        'mb-1 rounded-xl transition-shadow',
        isOver && 'shadow-[0_0_0_2px_var(--accent)]',
      )}
      data-testid="tasks-group-section"
      data-group={g.id}
    >
      {by !== 'none' && (
        <h3
          className={cn(
            'flex items-baseline gap-2 border-b border-border px-2 pb-1.5 pt-4 text-[14px] font-semibold',
            !g.tasks.length && 'text-fg-subtle',
          )}
        >
          {by === 'day' ? (
            g.day ? (
              <>
                {near ? relative : fmt.day(g.day, { weekday: 'long' })}
                <span className="text-[12px] font-normal text-fg-subtle">
                  {fmt.day(g.day, {
                    ...(near && { weekday: 'long' }),
                    day: 'numeric',
                    month: 'long',
                    ...(g.day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
                  })}
                </span>
              </>
            ) : (
              t('schedule.none')
            )
          ) : (
            <>
              {g.color && (
                <span
                  className="size-2.5 self-center rounded-full"
                  style={{ background: optionStrong(g.color) }}
                />
              )}
              {g.name ||
                t(
                  by === 'database'
                    ? g.id === TODO_SOURCE
                      ? 'todos'
                      : 'untitled'
                    : `without.${by}`,
                )}
            </>
          )}
          {g.tasks.length > 0 && (
            <span className="ml-auto text-[12px] font-normal text-fg-subtle tabular-nums">
              {g.tasks.length}
            </span>
          )}
        </h3>
      )}
      <ul className={cn(by !== 'none' && 'min-h-2 pt-0.5')}>{children}</ul>
    </section>
  );
}

function Empty({ list, filtering }: { list: TaskListId; filtering: boolean }) {
  const t = useTranslations('tasksTool');
  const { icon, color } = filtering ? { icon: Search, color: 'gray' } : LISTS[list];
  const Icon = icon;
  const key = filtering ? 'filter' : list;
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center" data-testid="tasks-empty">
      <span
        className="flex size-16 items-center justify-center rounded-[20px]"
        style={{ background: `var(--cb-${color})`, color: `var(--c-${color})` }}
      >
        <Icon className="size-8" strokeWidth={1.75} />
      </span>
      <p className="mt-4 text-[16px] font-semibold">{t(`empty.${key}.title`)}</p>
      <p className="mt-1 max-w-[340px] text-[13px] text-fg-muted">{t(`empty.${key}.hint`)}</p>
    </div>
  );
}

const Option = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="mb-3 last:mb-0">
    <span className="mb-1.5 block text-[12px] font-medium text-fg-muted">{label}</span>
    {children}
  </div>
);
const Chip = ({ children }: { children: ReactNode }) => (
  <span className="max-w-[160px] truncate rounded-md bg-hover px-1.5 py-0.5">{children}</span>
);

function FilterChip({
  tag,
  on,
  testId,
  onClick,
}: {
  tag: TaskTagDto;
  on: boolean;
  testId: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'flex h-6 max-w-full items-center gap-1.5 rounded-full border px-2 text-[12px] touch:h-9 touch:px-3',
        on
          ? 'border-accent bg-[color-mix(in_srgb,var(--accent)_12%,transparent)]'
          : 'border-border hover:bg-hover',
      )}
      data-testid={testId}
      data-title={tag.name}
    >
      <span
        className="size-2 shrink-0 rounded-full"
        style={{ background: optionStrong(tag.color) }}
      />
      <span className="truncate">{tag.name}</span>
    </button>
  );
}

function BulkButton({
  icon: Icon,
  label,
  onClick,
  testId,
}: {
  icon: LucideIcon;
  label: string;
  onClick: (rect: DOMRect) => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => onClick(e.currentTarget.getBoundingClientRect())}
      className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] hover:bg-hover touch:h-10"
      data-testid={testId}
    >
      <Icon className="size-4" />
      <span className="max-sm:sr-only">{label}</span>
    </button>
  );
}
