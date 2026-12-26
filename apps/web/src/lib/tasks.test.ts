import type { TaskDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import {
  groupTasks,
  listOf,
  matches,
  nextDays,
  NO_FILTER,
  sortTasks,
  taskDateOn,
  withTaskDate,
} from './tasks';

const TODAY = '2027-01-05';
const task = (title: string, day: string | null, extra: Partial<TaskDto> = {}): TaskDto =>
  withTaskDate(
    {
      key: title,
      kind: 'row',
      title,
      source: 'Aufgaben',
      databaseId: 'db',
      done: false,
      priority: null,
      tags: [],
      editedAt: '2027-01-01T12:00:00.000Z',
      ...extra,
    } as TaskDto,
    day ? { start: day, end: null, hasTime: false, timeZone: null } : null,
  );
const names = (l: TaskDto[]) => l.map((t) => t.title);
const high = { name: 'Hoch', color: 'red', rank: 0 };

describe('Aufgaben', () => {
  it('jede Aufgabe steht in genau einer Liste', () => {
    expect(listOf(task('a', null), TODAY)).toBe('inbox');
    expect(listOf(task('a', '2027-01-04'), TODAY)).toBe('overdue');
    expect(listOf(task('a', TODAY), TODAY)).toBe('today');
    expect(listOf(task('a', '2027-01-06'), TODAY)).toBe('upcoming');
    expect(listOf(task('a', null, { done: true }), TODAY)).toBe('done');
    // Mehrtägig und schon begonnen: heute
    expect(listOf({ day: '2027-01-01', endDay: '2027-01-08', done: false }, TODAY)).toBe('today');
  });

  it('sortiert nach Tag und Priorität', () => {
    const list = [
      task('ohne', null),
      task('spät', '2027-01-09'),
      task('normal', TODAY),
      task('wichtig', TODAY, { priority: high }),
    ];
    expect(names(sortTasks(list, 'today'))).toEqual(['wichtig', 'normal', 'spät', 'ohne']);
  });

  it('sucht ohne Akzente in Titel, Datenbank und Tags und filtert', () => {
    const t = task('Übung zu Brüchen', null, {
      priority: high,
      tags: [{ name: 'Mathe', color: 'blue' }],
    });
    const f = (x: Partial<typeof NO_FILTER>) => matches(t, { ...NO_FILTER, ...x });
    expect(f({ query: 'ubung mathe' })).toBe(true);
    expect(f({ query: 'physik' })).toBe(false);
    expect(f({ tag: 'mathe', priority: 0, source: 'db' })).toBe(true);
    expect(f({ priority: -1 })).toBe(false);
    expect(f({ source: 'todos' })).toBe(false);
  });

  it('gruppiert nach Tagen mit leeren Zielen, nach Priorität und Tag', () => {
    const list = [
      task('a', '2027-01-07'),
      task('b', '2027-02-01', { priority: high, tags: [{ name: 'Schule', color: 'blue' }] }),
    ];
    const days = groupTasks(list, 'day', { days: nextDays(TODAY, 2) });
    expect(days.map((g) => [g.id, g.tasks.length])).toEqual([
      ['2027-01-06', 0],
      ['2027-01-07', 1],
      ['2027-02-01', 1],
    ]);
    expect(groupTasks(list, 'priority').map((g) => g.name)).toEqual(['Hoch', null]);
    expect(groupTasks(list, 'tag').map((g) => g.name)).toEqual(['Schule', null]);
  });

  it('verschiebt mit Dauer, plant ohne Datum neu ein', () => {
    expect(taskDateOn(task('a', null), TODAY)).toMatchObject({ start: TODAY, hasTime: false });
    const long = withTaskDate(task('a', null), {
      start: '2027-01-01',
      end: '2027-01-03',
      hasTime: false,
      timeZone: null,
    });
    expect(taskDateOn(long, TODAY)).toMatchObject({ start: TODAY, end: '2027-01-07' });
  });
});
