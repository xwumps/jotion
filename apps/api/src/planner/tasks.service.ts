import { Injectable } from '@nestjs/common';
import { Prisma } from '@jotion/db';
import { addDays, dayInZone, safeTimeZone } from '@jotion/query';
import {
  tasksQuerySchema,
  type PageIcon,
  type PlannerItemDto,
  type TaskDto,
  type TasksDto,
} from '@jotion/shared';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { atLeast, PermissionService } from '../permissions/permission.service';
import {
  databaseTitleSql,
  DateRowsService,
  doneSql,
  storedDate,
  withoutSchoolSql,
} from './date-rows.service';
import { PlannerService } from './planner.service';
import { columns, optionsOf, PRIORITY_OPTIONS, type Columns } from './quick-capture.service';

const MAX_OPEN = 2000;
const MAX_DONE = 300;
/** To-dos in Seiten: so weit zurück und voraus */
const TODO_DAYS = 366;

interface OptionColumn {
  id: string;
  name: string;
  type: 'date' | 'select' | 'multi_select';
  config: object;
}

/**
 * Aufgaben-Zentrale: Zeilen aller sichtbaren Datenbanken, die sich abhaken lassen, auch ohne
 * Datum, dazu To-dos mit Datumserwähnung.
 */
@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly dates: DateRowsService,
    private readonly planner: PlannerService,
  ) {}

  async list(user: AuthUser, workspaceId: string, query: unknown): Promise<TasksDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const { view, tz } = parse(tasksQuerySchema, query);
    const timeZone = safeTimeZone(tz);
    const today = dayInZone(Date.now(), timeZone);
    const done = view === 'done';
    const max = done ? MAX_DONE : MAX_OPEN;
    const cols = await this.dates.doneColumns(workspaceId);
    const ids = [...cols.byDatabase.keys()];
    const known = await this.columns(ids);
    const dateIds = [...known.values()].flatMap((c) => (c.date ? [c.date.id] : []));
    const [found, todos] = await Promise.all([
      this.prisma.client.$queryRaw<
        {
          id: string;
          title: string;
          icon: PageIcon | null;
          edited_at: Date;
          database_id: string;
          database_title: string;
          start: Date | null;
          end: Date | null;
          has_time: boolean | null;
        }[]
      >`
        SELECT p.id::text, p.title, p.icon, p.last_edited_at AS edited_at, d.id::text AS database_id,
               ${databaseTitleSql(user.id)} AS database_title,
               v.v_date_start AS start, v.v_date_end AS "end", v.v_date_has_time AS has_time
          FROM pages p
          JOIN pages d ON d.id = p.database_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
          LEFT JOIN property_values v ON v.row_id = p.id AND v.property_id = ANY(${dateIds}::uuid[])
         WHERE p.workspace_id = ${workspaceId}::uuid AND p.kind = 'DATABASE_ROW'
           AND p.deleted_at IS NULL AND p.archived_at IS NULL
           AND p.database_id = ANY(${ids}::uuid[])
           ${withoutSchoolSql(['lessons', 'holidays'])}
           AND ${done ? Prisma.empty : Prisma.sql`NOT`} ${doneSql(cols)}
           AND ${PermissionService.visibleSql(user.id)}
         ORDER BY ${done ? Prisma.sql`p.last_edited_at DESC` : Prisma.sql`v.v_date_start NULLS LAST`}, p.id
         LIMIT ${max + 1}`,
      this.planner.todos(
        user.id,
        workspaceId,
        addDays(today, -TODO_DAYS),
        addDays(today, TODO_DAYS),
      ),
    ]);
    const rows = found.slice(0, max);
    const [levels, options, { tasks }] = await Promise.all([
      this.perms.levels(user.id, [...new Set(rows.flatMap((r) => [r.id, r.database_id]))]),
      this.options(rows, known),
      this.planner.items(
        user.id,
        [],
        todos.filter((t) => t.done === done),
      ),
    ]);
    return {
      today,
      tasks: [
        ...rows.map((r): TaskDto => {
          const c = known.get(r.database_id);
          const check = cols.byDatabase.get(r.database_id)!;
          const may = (min: 'interact' | 'edit') =>
            [r.id, r.database_id].every((id) => atLeast(levels.get(id) ?? 'none', min));
          const { start } = r;
          return {
            key: r.id,
            kind: 'row',
            pageId: r.id,
            title: r.title,
            icon: r.icon,
            source: r.database_title,
            databaseId: r.database_id,
            propertyId: c?.date?.id ?? null,
            propertyName: c?.date?.name ?? null,
            blockId: null,
            ...(start
              ? storedDate({ ...r, start }, timeZone)
              : { date: null, day: null, endDay: null }),
            done,
            check,
            canCheck: may('interact'),
            canEdit: may('edit'),
            ...options(r.id, r.database_id),
            editedAt: r.edited_at.toISOString(),
          };
        }),
        ...tasks.map((t: PlannerItemDto): TaskDto => ({
          ...t,
          priority: null,
          tags: [],
          editedAt: `${t.day}T00:00:00.000Z`,
        })),
      ],
      truncated: found.length > max,
    };
  }

  /** Spalten für Datum, Priorität und Tags je Datenbank, gewählt wie bei der Schnellerfassung */
  private async columns(ids: string[]): Promise<Map<string, Columns<OptionColumn>>> {
    const props = await this.prisma.client.dbProperty.findMany({
      where: { databaseId: { in: ids }, type: { in: ['date', 'select', 'multi_select'] } },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { id: true, databaseId: true, name: true, type: true, config: true },
    });
    return new Map(
      ids.map((id) => [
        id,
        columns(
          props
            .filter((p) => p.databaseId === id)
            .map((p) => ({
              id: p.id,
              name: p.name,
              type: p.type as OptionColumn['type'],
              config: (p.config ?? {}) as object,
            })),
        ),
      ]),
    );
  }

  /** Priorität und Tags der Zeilen */
  private async options(
    rows: { id: string; database_id: string }[],
    known: Map<string, Columns<OptionColumn>>,
  ): Promise<(rowId: string, databaseId: string) => Pick<TaskDto, 'priority' | 'tags'>> {
    const used = [...new Set(rows.map((r) => r.database_id))].flatMap((id) => {
      const c = known.get(id);
      return c ? [...(c.priority ? [c.priority] : []), ...c.tags] : [];
    });
    const values = await this.prisma.client.propertyValue.findMany({
      where: {
        rowId: { in: rows.map((r) => r.id) },
        propertyId: { in: used.map((p) => p.id) },
      },
      select: { rowId: true, propertyId: true, vOptionIds: true },
    });
    const stored = new Map(values.map((v) => [`${v.rowId}:${v.propertyId}`, v.vOptionIds]));
    const names = new Map(used.flatMap((p) => optionsOf(p).map((o) => [o.id, o])));
    const picked = (rowId: string, p: OptionColumn) =>
      (stored.get(`${rowId}:${p.id}`) ?? []).flatMap((id) => {
        const o = names.get(id);
        return o ? [{ name: o.name, color: o.color }] : [];
      });
    return (rowId, databaseId) => {
      const c = known.get(databaseId);
      const top = c?.priority ? picked(rowId, c.priority)[0] : undefined;
      const rank = (name: string) => {
        const i = [PRIORITY_OPTIONS.high, PRIORITY_OPTIONS.medium, PRIORITY_OPTIONS.low].findIndex(
          (r) => r.test(name.trim()),
        );
        return i < 0 ? 3 : i;
      };
      return {
        priority: top ? { ...top, rank: rank(top.name) } : null,
        tags: c ? c.tags.flatMap((p) => picked(rowId, p)) : [],
      };
    };
  }
}
