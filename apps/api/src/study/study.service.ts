import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { dayInZone } from '@jotion/query';
import {
  createDatabaseSchema,
  createViewSchema,
  OPTION_COLORS,
  queryRowsSchema,
  ROW_PAGE_MAX,
  type CreatablePropertyType,
  type DateValue,
  type RowDto,
  type SaveStudyPlanDto,
  type saveStudyPlanSchema,
  type SelectOption,
  type StudyPlanDto,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import type { z } from 'zod';
import type { AuthUser } from '../common/request-context';
import { SERVER_ENV } from '../config/config.module';
import { DatabaseAccessService } from '../databases/database-access';
import { DatabasesService } from '../databases/databases.service';
import { RowsService } from '../databases/rows.service';
import { PrismaService } from '../infra/prisma.service';
import { PagesService } from '../pages/pages.service';
import { PermissionService } from '../permissions/permission.service';

/** Spalten der Datenbank "Lernplan" */
const COLUMNS = {
  // "Erledigt" bzw. "Done" heißt sie auch für "Anstehend" auf der Startseite
  done: { type: 'checkbox', de: 'Erledigt', en: 'Done' },
  date: { type: 'date', de: 'Datum', en: 'Date' },
  exam: { type: 'select', de: 'Klausur', en: 'Exam' },
  minutes: { type: 'number', de: 'Dauer (Min.)', en: 'Duration (min)' },
} as const satisfies Record<string, { type: CreatablePropertyType; de: string; en: string }>;
type Column = keyof typeof COLUMNS;
type ColumnIds = Record<Column, string>;

/** Gemerkt in workspace_members.study_plan */
interface Stored extends Partial<ColumnIds> {
  databaseId: string;
}

/**
 * Lernplan. Jede Person hat je Bereich eine eigene, normale Datenbank "Lernplan" (privat); welche
 * das ist und welche Spalte wofür steht, merkt sich die Mitgliedschaft. So darf alles umbenannt,
 * verschoben und ergänzt werden. Fehlt die Datenbank oder eine Spalte, wird sie neu angelegt.
 */
@Injectable()
export class StudyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly access: DatabaseAccessService,
    private readonly databases: DatabasesService,
    private readonly rows: RowsService,
    private readonly pages: PagesService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  async get(user: AuthUser, workspaceId: string): Promise<StudyPlanDto> {
    const plan = await this.find(user, workspaceId);
    if (!plan) return { databaseId: null, open: [] };
    const { databaseId, date, exam, minutes } = plan;
    const names = exam ? await this.examNames(databaseId, exam) : new Map<string, string>();
    const open = (await this.openRows(user, plan)).map((r) => ({
      day: (r.values[date!] as DateValue).start.slice(0, 10),
      exam: names.get(String(exam ? r.values[exam] : '')) ?? '',
      minutes: Number(minutes ? (r.values[minutes] ?? 0) : 0),
    }));
    return { databaseId, open };
  }

  async save(
    user: AuthUser,
    workspaceId: string,
    input: z.output<typeof saveStudyPlanSchema>,
  ): Promise<SaveStudyPlanDto> {
    const plan = await this.ensure(user, workspaceId);
    const option = await this.examOption(user, plan, input.exam);
    let replaced = 0;
    if (input.replace) {
      const rowIds = (await this.openRows(user, plan))
        .filter((r) => r.values[plan.exam] === option)
        .map((r) => r.id);
      if (rowIds.length)
        replaced = (await this.rows.trash(user, plan.databaseId, { rowIds })).trashed;
    }
    for (const e of [...input.entries].sort((a, b) => a.day.localeCompare(b.day)))
      await this.rows.create(user, plan.databaseId, {
        title: e.title,
        values: {
          [plan.date]: { start: e.day, end: null, hasTime: false, timeZone: null },
          [plan.exam]: option,
          [plan.minutes]: e.minutes,
        },
        templateId: 'none',
      });
    return { databaseId: plan.databaseId, created: input.entries.length, replaced };
  }

  // -------------------------------------------------------------- Datenbank

  /** Gemerkte Datenbank mit den noch vorhandenen Spalten; null, wenn sie fehlt oder gesperrt ist. */
  private async find(user: AuthUser, workspaceId: string): Promise<Stored | null> {
    await this.perms.requireMember(user.id, workspaceId);
    const member = await this.prisma.client.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: user.id } },
      select: { studyPlan: true },
    });
    const stored = member?.studyPlan as Stored | null | undefined;
    if (!stored) return null;
    const access = await this.access
      .requireData(user.id, stored.databaseId, { schema: true })
      .catch(() => null);
    if (access?.page.workspaceId !== workspaceId) return null;
    const props = await this.access.properties(stored.databaseId);
    const out: Stored = { databaseId: stored.databaseId };
    for (const key of Object.keys(COLUMNS) as Column[]) {
      const prop = props.find((p) => p.id === stored[key]);
      if (prop?.type === COLUMNS[key].type) out[key] = prop.id;
    }
    return out;
  }

  private async ensure(user: AuthUser, workspaceId: string): Promise<Stored & ColumnIds> {
    const l = user.locale === 'en' ? 'en' : 'de';
    const found = await this.find(user, workspaceId);
    const databaseId = found?.databaseId ?? (await this.createDatabase(user, workspaceId, l));
    const ids = { ...found } as ColumnIds;
    for (const key of Object.keys(COLUMNS) as Column[])
      ids[key] ??= (
        await this.databases.createProperty(user, databaseId, {
          name: COLUMNS[key][l],
          type: COLUMNS[key].type,
        })
      ).id;
    if (!found) await this.createViews(user, databaseId, ids, l);
    const plan = { ...ids, databaseId };
    await this.prisma.client.workspaceMember.update({
      where: { workspaceId_userId: { workspaceId, userId: user.id } },
      data: { studyPlan: plan },
    });
    return plan;
  }

  private async createDatabase(user: AuthUser, workspaceId: string, l: 'de' | 'en') {
    const db = await this.databases.create(
      user,
      workspaceId,
      createDatabaseSchema.parse({
        title: l === 'de' ? 'Lernplan' : 'Study plan',
        scope: 'PRIVATE',
      }),
    );
    for (const p of db.properties) {
      if (p.type === 'title')
        await this.databases.updateProperty(user, db.id, p.id, {
          name: l === 'de' ? 'Thema' : 'Topic',
        });
      // Standard-Spalte "Tags" wird nicht gebraucht
      else await this.databases.deleteProperty(user, db.id, p.id);
    }
    await this.pages.update(user, db.id, { icon: { type: 'emoji', value: '📚' } });
    return db.id;
  }

  private async createViews(user: AuthUser, databaseId: string, ids: ColumnIds, l: 'de' | 'en') {
    const sorts = [{ propertyId: ids.date, direction: 'asc' }];
    const [first] = (await this.databases.get(user, databaseId)).views;
    await this.databases.updateView(user, databaseId, first!.id, {
      name: l === 'de' ? 'Anstehend' : 'Upcoming',
      config: {
        sorts,
        filter: {
          type: 'group',
          op: 'and',
          children: [
            {
              type: 'condition',
              propertyId: ids.date,
              operator: 'is_on_or_after',
              value: { kind: 'relative', preset: 'today' },
            },
          ],
        },
      },
    });
    const calendar = await this.databases.createView(
      user,
      databaseId,
      createViewSchema.parse({ name: l === 'de' ? 'Kalender' : 'Calendar', type: 'calendar' }),
    );
    await this.databases.updateView(user, databaseId, calendar.id, {
      config: { calendar: { datePropertyId: ids.date } },
    });
    const all = await this.databases.createView(
      user,
      databaseId,
      createViewSchema.parse({ name: l === 'de' ? 'Alle' : 'All', type: 'table' }),
    );
    await this.databases.updateView(user, databaseId, all.id, { config: { sorts } });
  }

  private async examOptions(databaseId: string, propertyId: string): Promise<SelectOption[]> {
    const prop = (await this.access.properties(databaseId)).find((p) => p.id === propertyId);
    return (prop?.config as { options?: SelectOption[] } | undefined)?.options ?? [];
  }

  private async examNames(databaseId: string, propertyId: string) {
    return new Map((await this.examOptions(databaseId, propertyId)).map((o) => [o.id, o.name]));
  }

  /** Option mit dem Namen der Klausur, bei Bedarf neu */
  private async examOption(user: AuthUser, plan: Stored & ColumnIds, name: string) {
    const options = await this.examOptions(plan.databaseId, plan.exam);
    const found = options.find((o) => o.name.toLowerCase() === name.toLowerCase());
    if (found) return found.id;
    const colors = OPTION_COLORS.slice(3);
    const option = { id: randomUUID(), name, color: colors[options.length % colors.length]! };
    await this.databases.updateProperty(user, plan.databaseId, plan.exam, {
      config: { options: [...options, option] },
    });
    return option.id;
  }

  /** Nicht erledigte Einträge ab heute */
  private async openRows(user: AuthUser, plan: Stored): Promise<RowDto[]> {
    if (!plan.date) return [];
    const out: RowDto[] = [];
    let cursor: string | null = null;
    do {
      const res = await this.rows.query(
        user,
        plan.databaseId,
        queryRowsSchema.parse({
          limit: ROW_PAGE_MAX,
          cursor,
          sorts: [{ propertyId: plan.date, direction: 'asc' }],
          filter: {
            type: 'group',
            op: 'and',
            children: [
              {
                type: 'condition',
                propertyId: plan.date,
                operator: 'is_on_or_after',
                value: { kind: 'exact', date: dayInZone(Date.now(), this.env.JOTION_TIMEZONE) },
              },
              ...(plan.done
                ? [{ type: 'condition', propertyId: plan.done, operator: 'is', value: false }]
                : []),
            ],
          },
        }),
      );
      out.push(...res.rows);
      cursor = res.nextCursor;
    } while (cursor && out.length < 1000);
    return out;
  }
}
