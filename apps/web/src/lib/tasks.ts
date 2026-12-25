import type { DateValue, TaskDto } from '@jotion/shared';
import { addDays, localDay } from '../components/database/views/dates';
import { moveToDay } from './planner';

/** Aufgaben-Zentrale: Listen, Filter und Gruppen im Browser berechnen, reine Funktionen */

export const TASK_LISTS = ['inbox', 'today', 'upcoming', 'overdue', 'done'] as const;
export type TaskListId = (typeof TASK_LISTS)[number];
export const TASK_GROUPS = ['day', 'database', 'priority', 'tag', 'none'] as const;
export type TaskGroupBy = (typeof TASK_GROUPS)[number];

/** In welche Liste eine offene Aufgabe gehört (genau eine) */
export function listOf(task: Pick<TaskDto, 'day' | 'endDay' | 'done'>, today: string): TaskListId {
  if (task.done) return 'done';
  if (!task.day) return 'inbox';
  if (task.endDay! < today) return 'overdue';
  return task.day > today ? 'upcoming' : 'today';
}

export interface TaskFilter {
  query: string;
  /** Datenbank bzw. "todos" für To-dos in Seiten */
  source: string | null;
  tag: string | null;
  /** Rang der Priorität, -1 für ohne */
  priority: number | null;
}
export const NO_FILTER: TaskFilter = { query: '', source: null, tag: null, priority: null };
export const TODO_SOURCE = 'todos';
export const sourceOf = (t: TaskDto) => (t.kind === 'todo' ? TODO_SOURCE : t.databaseId!);

const fold = (s: string) => s.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

export function matches(task: TaskDto, f: TaskFilter): boolean {
  if (f.source && sourceOf(task) !== f.source) return false;
  if (f.tag && !task.tags.some((t) => fold(t.name) === fold(f.tag!))) return false;
  if (f.priority !== null && (task.priority?.rank ?? -1) !== f.priority) return false;
  const text = fold([task.title, task.source, ...task.tags.map((t) => t.name)].join(' '));
  return fold(f.query)
    .split(/\s+/)
    .every((w) => text.includes(w));
}

const byUrgency = (a: TaskDto, b: TaskDto) =>
  (a.day ?? '9999').localeCompare(b.day ?? '9999') ||
  Number(a.date?.hasTime ?? false) - Number(b.date?.hasTime ?? false) ||
  (a.date?.hasTime && b.date?.hasTime ? a.date.start.localeCompare(b.date.start) : 0) ||
  (a.priority?.rank ?? 4) - (b.priority?.rank ?? 4) ||
  a.title.localeCompare(b.title);

/** Erledigtes: zuletzt Bearbeitetes zuerst */
export const sortTasks = (tasks: TaskDto[], list: TaskListId): TaskDto[] =>
  [...tasks].sort(list === 'done' ? (a, b) => b.editedAt.localeCompare(a.editedAt) : byUrgency);

export interface TaskGroup {
  id: string;
  /** Tag JJJJ-MM-TT bei Gruppen nach Tagen */
  day: string | null;
  /** Name der Gruppe; null: ohne Datenbank, Priorität oder Tag */
  name: string | null;
  color: string | null;
  tasks: TaskDto[];
}

/**
 * Sortierte Aufgaben in Gruppen teilen. `days` sind Tage, die auch leer erscheinen (Ziele zum
 * Verschieben).
 */
export function groupTasks(
  tasks: TaskDto[],
  by: TaskGroupBy,
  { days = [], done = false }: { days?: string[]; done?: boolean } = {},
): TaskGroup[] {
  const groups = new Map<string, TaskGroup>();
  const group = (id: string, rest: Partial<TaskGroup> = {}) => {
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { id, day: null, name: null, color: null, tasks: [], ...rest }));
    return g;
  };
  if (by === 'day') for (const day of days) group(day, { day });
  for (const task of tasks) {
    if (by === 'none') group('all').tasks.push(task);
    else if (by === 'day') {
      const day = done ? localDay(new Date(task.editedAt)) : task.day;
      group(day ?? 'none', { day }).tasks.push(task);
    } else if (by === 'database')
      group(sourceOf(task), { name: task.kind === 'todo' ? null : task.source }).tasks.push(task);
    else if (by === 'priority')
      group(task.priority ? `${task.priority.rank}|${task.priority.name}` : '9', {
        name: task.priority?.name ?? null,
        color: task.priority?.color ?? null,
      }).tasks.push(task);
    else {
      const tag = task.tags[0];
      group(tag?.name ?? '', { name: tag?.name ?? null, color: tag?.color ?? null }).tasks.push(
        task,
      );
    }
  }
  const list = [...groups.values()];
  if (by === 'day')
    return list.sort((a, b) => (done ? b.id.localeCompare(a.id) : a.id.localeCompare(b.id)));
  if (by === 'priority') return list.sort((a, b) => a.id.localeCompare(b.id));
  if (by === 'none') return list;
  // Ohne Namen zuletzt
  return list.sort(
    (a, b) =>
      Number(a.name === null) - Number(b.name === null) ||
      (a.name ?? '').localeCompare(b.name ?? ''),
  );
}

/** Lässt sich das Datum setzen bzw. entfernen? */
export const canSchedule = (t: TaskDto) => t.canEdit && (t.kind === 'todo' || !!t.propertyId);
export const canUnschedule = (t: TaskDto) => canSchedule(t) && t.kind === 'row';

/** Auf einen Tag legen; Uhrzeit und Dauer bleiben, ohne Datum entsteht ein ganzer Tag */
export const taskDateOn = (t: TaskDto, day: string): DateValue =>
  t.date
    ? moveToDay(t.date, t.day!, day)
    : { start: day, end: null, hasTime: false, timeZone: null };

export function withTaskDate(t: TaskDto, date: DateValue | null): TaskDto {
  if (!date) return { ...t, date: null, day: null, endDay: null };
  const dayOf = (s: string) => (date.hasTime ? localDay(new Date(s)) : s.slice(0, 10));
  return { ...t, date, day: dayOf(date.start), endDay: dayOf(date.end ?? date.start) };
}

/** Die nächsten Tage in "Demnächst", auch ohne Aufgaben */
export const nextDays = (today: string, count = 7) =>
  Array.from({ length: count }, (_, i) => addDays(today, i + 1));

/** Farbe des Kreises zum Abhaken */
export const PRIORITY_COLORS = ['red', 'orange', 'blue'];
