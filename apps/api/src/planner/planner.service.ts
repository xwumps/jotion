import { Injectable } from '@nestjs/common';
import { addDays, dayInZone, safeTimeZone } from '@jotion/query';
import {
  plannerQuerySchema,
  type PageIcon,
  type PermissionLevel,
  type PlannerDto,
  type PlannerItemDto,
} from '@jotion/shared';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { atLeast, PermissionService } from '../permissions/permission.service';
import { DateRowsService, type DateRow } from './date-rows.service';

const MENTION = /@(\d{4}-\d{2}-\d{2})/;
const OVERDUE_DAYS = 366;
type Todo = Omit<PlannerItemDto, 'canCheck' | 'canEdit'> & { locked: boolean };
export const byTime = (a: PlannerItemDto, b: PlannerItemDto) =>
  a.day.localeCompare(b.day) ||
  Number(a.date.hasTime) - Number(b.date.hasTime) ||
  a.date.start.localeCompare(b.date.start) ||
  a.title.localeCompare(b.title);

/** "Mein Tag": Aufgaben, Termine und To-dos eines Zeitraums, dazu Überfälliges */
@Injectable()
export class PlannerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly dates: DateRowsService,
  ) {}

  async get(user: AuthUser, workspaceId: string, query: unknown): Promise<PlannerDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const { from, to, tz } = parse(plannerQuerySchema, query);
    const timeZone = safeTimeZone(tz);
    const today = dayInZone(Date.now(), timeZone);
    const without: ('lessons' | 'holidays')[] = ['lessons', 'holidays'];
    const past = { from: addDays(today, -OVERDUE_DAYS), to: addDays(today, -1) };
    const [rows, late, todos] = await Promise.all([
      this.dates.find(user.id, workspaceId, { from, to, timeZone, without, limit: 1000 }),
      this.dates.find(user.id, workspaceId, {
        ...past,
        timeZone,
        without,
        limit: 200,
        newestFirst: true,
        open: true,
        tasksOnly: true,
      }),
      this.todos(
        user.id,
        workspaceId,
        from < past.from ? from : past.from,
        to > past.to ? to : past.to,
      ),
    ]);
    const all = [...rows, ...late];
    const { item, tasks } = await this.items(user.id, all, todos);
    // Je Zeile einmal: "Beginn" und "Fällig" sind dieselbe überfällige Aufgabe
    const seen = new Set<string>();
    const overdue = [
      ...late.filter((r) => r.endDay < today).map(item),
      ...tasks.filter((t) => t.day < today && !t.done),
    ]
      .sort((a, b) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title))
      .filter((i) => i.kind === 'todo' || (!seen.has(i.pageId) && seen.add(i.pageId)));
    return {
      today,
      items: [...rows.map(item), ...tasks.filter((t) => t.day >= from && t.day <= to)].sort(byTime),
      overdue: overdue.slice(0, 100),
    };
  }

  /** Zeilen und To-dos als Einträge mit dem, was die Person damit tun darf */
  async items(userId: string, rows: DateRow[], todos: Todo[]) {
    const levels = await this.perms.levels(userId, [
      ...new Set([...rows.flatMap((r) => [r.rowId, r.databaseId]), ...todos.map((t) => t.pageId)]),
    ]);
    const has = (min: PermissionLevel, ...ids: string[]) =>
      ids.every((id) => atLeast(levels.get(id) ?? 'none', min));
    return {
      item: (r: DateRow): PlannerItemDto => ({
        key: `${r.rowId}:${r.propertyId}`,
        kind: 'row',
        pageId: r.rowId,
        title: r.title,
        icon: r.icon,
        source: r.databaseTitle,
        databaseId: r.databaseId,
        propertyId: r.propertyId,
        propertyName: r.propertyName,
        blockId: null,
        date: r.date,
        day: r.day,
        endDay: r.endDay,
        done: r.done,
        check: r.check,
        // Werte schreiben verlangt die Rechte auf der Datenbank
        canCheck: r.check !== null && has('interact', r.rowId, r.databaseId),
        canEdit: has('edit', r.rowId, r.databaseId),
      }),
      tasks: todos.map(({ locked, ...t }): PlannerItemDto => ({
        ...t,
        canCheck: !locked && has('interact', t.pageId),
        canEdit: !locked && has('edit', t.pageId),
      })),
    };
  }

  /** To-dos, in deren Text ein Datum erwähnt ist (@Datum), aus den Blöcken der Seiten */
  async todos(userId: string, workspaceId: string, from: string, to: string): Promise<Todo[]> {
    const rows = await this.prisma.client.$queryRaw<
      {
        page_id: string;
        block_id: string;
        checked: boolean;
        text: string;
        page_title: string;
        icon: PageIcon | null;
        locked: boolean;
      }[]
    >`
      SELECT * FROM (
        SELECT t.page_id::text, t.id AS block_id, COALESCE(t.props->>'checked', 'false') = 'true' AS checked,
               string_agg(c.plain_text, ' ' ORDER BY c.position) AS text, p.title AS page_title, p.icon,
               COALESCE(p.settings->>'locked', 'false') = 'true' AS locked
          FROM blocks c
          JOIN blocks t ON t.page_id = c.page_id AND t.id = c.parent_block_id AND t.type = 'taskItem'
          JOIN pages p ON p.id = t.page_id
         WHERE c.type = 'paragraph' AND c.plain_text LIKE '%@____-__-__%'
           AND p.workspace_id = ${workspaceId}::uuid AND p.deleted_at IS NULL AND p.archived_at IS NULL
           AND p.kind IN ('PAGE', 'DATABASE_ROW') AND ${PermissionService.visibleSql(userId)}
         GROUP BY t.page_id, t.id, t.props, p.title, p.icon, p.settings) x
       WHERE substring(text FROM '@(\\d{4}-\\d{2}-\\d{2})') BETWEEN ${from} AND ${to}
       ORDER BY substring(text FROM '@(\\d{4}-\\d{2}-\\d{2})') DESC
       LIMIT 500`;
    return rows.map((r) => {
      const day = MENTION.exec(r.text)![1]!;
      return {
        key: `${r.page_id}:${r.block_id}`,
        kind: 'todo' as const,
        pageId: r.page_id,
        title: r.text.replace(MENTION, '').replace(/\s+/g, ' ').trim(),
        icon: r.icon,
        source: r.page_title,
        databaseId: null,
        propertyId: null,
        propertyName: null,
        blockId: r.block_id,
        date: { start: day, end: null, hasTime: false, timeZone: null },
        day,
        endDay: day,
        done: r.checked,
        check: null,
        locked: r.locked,
      };
    });
  }
}
