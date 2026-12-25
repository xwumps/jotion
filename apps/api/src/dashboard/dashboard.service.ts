import { Injectable } from '@nestjs/common';
import type { Prisma } from '@jotion/db';
import {
  dashboardSchema,
  defaultWidgets,
  type AgendaDto,
  type AgendaItemDto,
  type DashboardDto,
  type DashboardScope,
} from '@jotion/shared';
import { addDays, dayInZone, safeTimeZone } from '@jotion/query';
import { forbidden } from '../common/errors';
import { parse } from '../common/validation';
import type { AuthUser } from '../common/request-context';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { DateRowsService, type DateRow } from '../planner/date-rows.service';

const keyOf = (scope: DashboardScope, userId: string) =>
  scope === 'shared' ? 'shared' : `user:${userId}`;

/**
 * Dashboard je Nutzer oder geteilt im Workspace (nur Owner bearbeiten das geteilte) und die
 * Agenda: anstehende und überfällige Einträge aus allen sichtbaren Datenbanken mit Datum.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly dates: DateRowsService,
  ) {}

  async get(user: AuthUser, workspaceId: string, scope: DashboardScope): Promise<DashboardDto> {
    const role = await this.perms.requireMember(user.id, workspaceId);
    const row = await this.prisma.client.dashboard.findUnique({
      where: { workspaceId_key: { workspaceId, key: keyOf(scope, user.id) } },
    });
    let widgets = defaultWidgets();
    if (row) {
      const parsed = dashboardSchema.safeParse(row.config);
      widgets = parsed.success ? parsed.data.widgets : widgets;
    }
    return {
      scope,
      widgets,
      canEdit: scope === 'personal' || role === 'OWNER',
      isDefault: !row,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  async save(
    user: AuthUser,
    workspaceId: string,
    scope: DashboardScope,
    input: unknown,
  ): Promise<DashboardDto> {
    const role = await this.perms.requireMember(user.id, workspaceId);
    if (scope === 'shared' && role !== 'OWNER')
      throw forbidden('Nur Owner bearbeiten das geteilte Dashboard');
    const config = parse(dashboardSchema, input);
    // Doppelte Widget-IDs vermeiden (Raster-Layout braucht eindeutige Schlüssel)
    const seen = new Set<string>();
    config.widgets = config.widgets.filter((w) => !seen.has(w.id) && seen.add(w.id));
    await this.prisma.client.dashboard.upsert({
      where: { workspaceId_key: { workspaceId, key: keyOf(scope, user.id) } },
      create: {
        workspaceId,
        key: keyOf(scope, user.id),
        config: config as Prisma.InputJsonValue,
        updatedById: user.id,
      },
      update: { config: config as Prisma.InputJsonValue, updatedById: user.id },
    });
    return this.get(user, workspaceId, scope);
  }

  /** Anstehend (heute bis heute + days) und überfällig (vor heute, letztes Jahr), ohne Erledigtes. */
  async agenda(
    user: AuthUser,
    workspaceId: string,
    days: number,
    tzInput?: string,
  ): Promise<AgendaDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const tz = safeTimeZone(tzInput);
    const today = dayInZone(Date.now(), tz);
    const until = addDays(today, Math.min(90, Math.max(1, days)));
    const range = { timeZone: tz, limit: 1000, without: ['lessons' as const] };
    const [next, late] = await Promise.all([
      this.dates.find(user.id, workspaceId, { ...range, from: today, to: until, open: true }),
      this.dates.find(user.id, workspaceId, {
        ...range,
        from: addDays(today, -366),
        to: addDays(today, -1),
        newestFirst: true,
        open: true,
      }),
    ]);
    const toItem = (r: DateRow): AgendaItemDto => ({
      rowId: r.rowId,
      title: r.title,
      icon: r.icon,
      databaseId: r.databaseId,
      databaseTitle: r.databaseTitle,
      propertyName: r.propertyName,
      date: r.date,
      day: r.day,
    });
    const upcoming = next
      .sort((a, b) => a.day.localeCompare(b.day) || a.date.start.localeCompare(b.date.start))
      .slice(0, 100)
      .map(toItem);
    const overdue = late
      .filter((r) => r.endDay < today)
      .sort((a, b) => b.day.localeCompare(a.day))
      .slice(0, 100)
      .map(toItem);
    return { upcoming, overdue };
  }
}
