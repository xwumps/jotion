import { Injectable } from '@nestjs/common';
import { Prisma, type Habit } from '@jotion/db';
import { addDays, dayInZone, safeTimeZone } from '@jotion/query';
import {
  createHabitSchema,
  HABIT_DAYS,
  habitCheckSchema,
  habitOrderSchema,
  MAX_HABITS,
  updateHabitSchema,
  type HabitColor,
  type HabitDto,
  type PageIcon,
} from '@jotion/shared';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);

/** Gewohnheiten gehören immer genau einem Nutzer; andere sehen sie nie, auch keine Owner. */
@Injectable()
export class HabitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
  ) {}

  async list(user: AuthUser, workspaceId: string, tz?: string): Promise<HabitDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const since = addDays(dayInZone(Date.now(), safeTimeZone(tz)), 1 - HABIT_DAYS);
    const rows = await this.prisma.client.habit.findMany({
      where: { userId: user.id, workspaceId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: { checks: { where: { day: { gte: toDate(since) } }, orderBy: { day: 'asc' } } },
    });
    return rows.map((r) =>
      toDto(
        r,
        r.checks.map((c) => toDay(c.day)),
      ),
    );
  }

  async create(user: AuthUser, workspaceId: string, body: unknown): Promise<HabitDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const input = parse(createHabitSchema, body);
    const where = { userId: user.id, workspaceId };
    const { _count, _max } = await this.prisma.client.habit.aggregate({
      where,
      _count: true,
      _max: { position: true },
    });
    if (_count >= MAX_HABITS)
      throw new AppError('validation_failed', `Höchstens ${MAX_HABITS} Gewohnheiten`);
    const row = await this.prisma.client.habit.create({
      data: { ...where, ...input, icon: iconJson(input.icon), position: (_max.position ?? 0) + 1 },
    });
    return toDto(row, []);
  }

  async update(user: AuthUser, id: string, body: unknown): Promise<void> {
    const { archived, icon, ...rest } = parse(updateHabitSchema, body);
    await this.own(user, id);
    await this.prisma.client.habit.update({
      where: { id },
      data: {
        ...rest,
        ...(icon !== undefined ? { icon: iconJson(icon) } : {}),
        ...(archived !== undefined ? { archivedAt: archived ? new Date() : null } : {}),
      },
    });
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    await this.own(user, id);
    await this.prisma.client.habit.delete({ where: { id } });
  }

  async order(user: AuthUser, workspaceId: string, body: unknown): Promise<void> {
    await this.perms.requireMember(user.id, workspaceId);
    const { ids } = parse(habitOrderSchema, body);
    // Fremde und unbekannte IDs treffen keine Zeile
    await this.prisma.client.$transaction(
      ids.map((id, i) =>
        this.prisma.client.habit.updateMany({
          where: { id, userId: user.id, workspaceId },
          data: { position: i + 1 },
        }),
      ),
    );
  }

  /** Setzt oder entfernt den Haken; zweimal dasselbe ist erlaubt */
  async check(user: AuthUser, id: string, day: string, body: unknown): Promise<void> {
    const { done } = parse(habitCheckSchema, body);
    if (!DAY_RE.test(day) || Number.isNaN(toDate(day).getTime()) || toDay(toDate(day)) !== day)
      throw new AppError('validation_failed', 'Ungültiger Tag');
    // Der heutige Tag des Nutzers kann dem Server um einen Tag voraus sein
    if (toDate(day).getTime() > Date.now() + 86_400_000)
      throw new AppError('validation_failed', 'Der Tag liegt in der Zukunft');
    await this.own(user, id);
    const key = { habitId: id, day: toDate(day) };
    if (done) await this.prisma.client.habitCheck.createMany({ data: [key], skipDuplicates: true });
    else await this.prisma.client.habitCheck.deleteMany({ where: key });
  }

  private async own(user: AuthUser, id: string): Promise<Habit> {
    const row = await this.prisma.client.habit.findFirst({ where: { id, userId: user.id } });
    if (!row) throw notFound('Gewohnheit');
    await this.perms.requireMember(user.id, row.workspaceId);
    return row;
  }
}

const iconJson = (icon: PageIcon | null) =>
  icon ? (icon as Prisma.InputJsonValue) : Prisma.DbNull;

function toDto(r: Habit, checks: string[]): HabitDto {
  return {
    id: r.id,
    name: r.name,
    icon: r.icon as PageIcon | null,
    color: r.color as HabitColor,
    weekdays: r.weekdays,
    archived: !!r.archivedAt,
    checks,
  };
}
