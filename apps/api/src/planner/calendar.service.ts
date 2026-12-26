import { Injectable } from '@nestjs/common';
import { safeTimeZone } from '@jotion/query';
import { calendarQuerySchema, type CalendarDto, type PageIcon } from '@jotion/shared';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { atLeast, PermissionService } from '../permissions/permission.service';
import { DateRowsService, withoutSchoolSql } from './date-rows.service';
import { byTime, PlannerService } from './planner.service';
import { columns } from './quick-capture.service';

const MAX_ITEMS = 3000;

/** Kalender: alle Einträge eines Zeitraums und die Datenbanken, aus denen sie kommen */
@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly dates: DateRowsService,
    private readonly planner: PlannerService,
  ) {}

  async get(user: AuthUser, workspaceId: string, query: unknown): Promise<CalendarDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const { from, to, tz } = parse(calendarQuerySchema, query);
    const [rows, todos, calendars] = await Promise.all([
      this.dates.find(user.id, workspaceId, {
        from,
        to,
        timeZone: safeTimeZone(tz),
        // Stunden und Ferien zeigt der Stundenplan selbst
        without: ['lessons', 'holidays'],
        limit: MAX_ITEMS + 1,
      }),
      this.planner.todos(user.id, workspaceId, from, to),
      this.sources(user.id, workspaceId),
    ]);
    const { item, tasks } = await this.planner.items(user.id, rows.slice(0, MAX_ITEMS), todos);
    return {
      calendars,
      items: [...rows.slice(0, MAX_ITEMS).map(item), ...tasks].sort(byTime),
      truncated: rows.length > MAX_ITEMS,
    };
  }

  /** Sichtbare Datenbanken mit einer Spalte für ein Datum */
  private async sources(userId: string, workspaceId: string): Promise<CalendarDto['calendars']> {
    const props = await this.prisma.client.$queryRaw<
      {
        database_id: string;
        title: string;
        icon: PageIcon | null;
        id: string;
        name: string;
      }[]
    >`
      SELECT d.id::text AS database_id, d.title, d.icon, dp.id::text, dp.name
        FROM db_properties dp JOIN pages d ON d.id = dp.database_id
       WHERE d.workspace_id = ${workspaceId}::uuid AND d.deleted_at IS NULL AND d.archived_at IS NULL
         AND dp.type = 'date' AND ${PermissionService.visibleSql(userId, 'd')}
         ${withoutSchoolSql(['lessons', 'holidays'])}
       ORDER BY lower(d.title), d.id, dp.position COLLATE "C"`;
    const [levels, { byDatabase }] = await Promise.all([
      this.perms.levels(userId, [...new Set(props.map((p) => p.database_id))]),
      this.dates.doneColumns(workspaceId),
    ]);
    return [...levels.keys()]
      .map((id) => {
        const own = props.filter((p) => p.database_id === id);
        const date = columns(own.map((p) => ({ ...p, type: 'date' as const, config: {} }))).date!;
        return {
          id,
          title: date.title,
          icon: date.icon,
          propertyId: date.id,
          tasks: byDatabase.has(id),
          canEdit: atLeast(levels.get(id)!, 'edit'),
        };
      })
      .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  }
}
