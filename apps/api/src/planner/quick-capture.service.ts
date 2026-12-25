import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { addDays, dayInZone, safeTimeZone, zonedTime } from '@jotion/query';
import {
  createDatabaseSchema,
  createPropertySchema,
  createRowSchema,
  parseQuickTask,
  QUICK_TASK_MAX_LINES,
  quickCaptureSettingsSchema,
  quickTasksSchema,
  splitQuickTasks,
  updatePropertySchema,
  type DateValue,
  type PageIcon,
  type QuickCaptureDto,
  type QuickPriority,
  type QuickTask,
  type QuickTaskPart,
  type QuickTasksResultDto,
  type SelectOption,
} from '@jotion/shared';
import { CollabService } from '../collab/collab.service';
import { AppError } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { DatabaseAccessService, type LoadedProperty } from '../databases/database-access';
import { DatabasesService } from '../databases/databases.service';
import { RowsService } from '../databases/rows.service';
import { PrismaService } from '../infra/prisma.service';
import { atLeast, PermissionService } from '../permissions/permission.service';

const DATE_NAME = /fällig|abgabe|termin|datum|wann|due|deadline|date|when/i;
const PRIORITY_NAME = /priorit|wichtig|dringlich|importance|urgency/i;
const TAG_NAME = /tag|thema|themen|fach|kategorie|bereich|label|topic|subject|category/i;
/** Optionen einer Spalte "Priorität", je Stufe mögliche Namen */
export const PRIORITY_OPTIONS: Record<QuickPriority, RegExp> = {
  high: /^(hoch|high|wichtig|dringend|urgent|1|a|p1)$/i,
  medium: /^(mittel|normal|medium|2|b|p2)$/i,
  low: /^(niedrig|gering|low|3|c|p3)$/i,
};
const OPTION_TYPES = ['select', 'multi_select'];

type Column = Pick<LoadedProperty, 'id' | 'name' | 'type' | 'config'>;
export interface Columns<P extends Column = LoadedProperty> {
  date: P | null;
  priority: P | null;
  /** Spalten, deren Optionen zu Tags passen dürfen, bevorzugte zuerst */
  tags: P[];
}
export const optionsOf = (p: Column) =>
  ((p.config as { options?: SelectOption[] }).options ?? []) as SelectOption[];

/** Wohin welche Angabe kommt: nach Typ, bei mehreren Spalten nach Name */
export function columns<P extends Column>(props: P[]): Columns<P> {
  const dates = props.filter((p) => p.type === 'date');
  const selects = props.filter((p) => OPTION_TYPES.includes(p.type));
  const priority = selects.find((p) => PRIORITY_NAME.test(p.name)) ?? null;
  const rank = (p: P) => (TAG_NAME.test(p.name) ? 0 : 2) + (p.type === 'multi_select' ? 0 : 1);
  return {
    date: dates.find((p) => DATE_NAME.test(p.name)) ?? dates[0] ?? null,
    priority,
    tags: selects.filter((p) => p !== priority).sort((a, b) => rank(a) - rank(b)),
  };
}

/** Schnellerfassung: Zeilen aus Text anlegen ("Mathe lernen morgen 18 Uhr #schule !hoch") */
@Injectable()
export class QuickCaptureService {
  /** Laufendes Anlegen der eigenen Liste, damit zwei schnelle Aufgaben sie nicht doppelt anlegen */
  private readonly creating = new Map<string, Promise<string>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly access: DatabaseAccessService,
    private readonly databases: DatabasesService,
    private readonly rows: RowsService,
    private readonly collab: CollabService,
  ) {}

  async get(user: AuthUser, workspaceId: string): Promise<QuickCaptureDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const [databaseId, databases] = await Promise.all([
      this.target(user.id, workspaceId),
      this.prisma.client.$queryRaw<{ id: string; title: string; icon: PageIcon | null }[]>`
        SELECT p.id::text, p.title, p.icon
          FROM pages p JOIN databases d ON d.id = p.id AND d.source_database_id IS NULL
         WHERE p.workspace_id = ${workspaceId}::uuid AND p.kind = 'DATABASE'
           AND p.deleted_at IS NULL AND p.archived_at IS NULL
           AND ${PermissionService.visibleSql(user.id, 'p', 'edit')}
         ORDER BY lower(p.title), p.id LIMIT 500`,
    ]);
    const c = databaseId ? columns(await this.access.properties(databaseId)) : null;
    return {
      databaseId,
      // Die eigene Liste bringt alle Spalten mit
      fields: {
        date: !c || c.date !== null,
        priority: !c || c.priority !== null,
        tags: !c || c.tags.length > 0,
      },
      databases,
    };
  }

  async setTarget(user: AuthUser, workspaceId: string, body: unknown): Promise<QuickCaptureDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const { databaseId } = parse(quickCaptureSettingsSchema, body);
    if (databaseId) {
      const { data } = await this.access.requireData(user.id, databaseId, { level: 'edit' });
      if (data.page.workspaceId !== workspaceId)
        throw new AppError('validation_failed', 'Datenbank gehört zu einem anderen Workspace');
      await this.remember(user.id, workspaceId, data.db.id);
    } else
      await this.prisma.client.quickCaptureTarget.deleteMany({
        where: { userId: user.id, workspaceId },
      });
    return this.get(user, workspaceId);
  }

  async capture(user: AuthUser, workspaceId: string, body: unknown): Promise<QuickTasksResultDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const input = parse(quickTasksSchema, body);
    const lines = splitQuickTasks(input.text);
    if (!lines.length) throw new AppError('validation_failed', 'Kein Text für eine Aufgabe');
    if (lines.length > QUICK_TASK_MAX_LINES)
      throw new AppError(
        'validation_failed',
        `Höchstens ${QUICK_TASK_MAX_LINES} Aufgaben auf einmal`,
      );
    const databaseId = await this.requireTarget(user, workspaceId);
    const cols = columns(await this.access.properties(databaseId));

    const timeZone = safeTimeZone(input.timeZone);
    const now = Date.now();
    const today = dayInZone(now, timeZone);
    // Wofür es keine Spalte gibt, das bleibt im Titel, damit nichts verloren geht
    const ignore: QuickTaskPart[] = [...(input.ignore ?? [])];
    if (!cols.date) ignore.push('date');
    if (!cols.priority) ignore.push('priority');
    if (!cols.tags.length) ignore.push('tags');
    const tasks = lines.map((line) =>
      parseQuickTask(line, {
        today,
        nowMinutes: Math.floor((now - zonedTime(today, 0, 0, timeZone)) / 60_000),
        defaultDay: input.defaultDay,
        ignore,
      }),
    );

    const pick = await this.options(user, databaseId, cols, tasks);
    const rows: QuickTasksResultDto['rows'] = [];
    for (const task of tasks) {
      const values: Record<string, unknown> = pick(task);
      if (cols.date && task.day) values[cols.date.id] = dateValue(task, timeZone);
      const row = await this.rows.create(
        user,
        databaseId,
        parse(createRowSchema, { title: task.title.slice(0, 2000), values }),
      );
      rows.push({ id: row.id, title: row.title });
    }
    if (input.note?.trim() && rows.length === 1) await this.collab.addText(rows[0]!.id, input.note);
    return { databaseId, rows };
  }

  /**
   * Tags und Priorität auf Optionen abbilden. Tags treffen vorhandene Optionen in allen passenden
   * Spalten ("#mathe" im Fach), neue kommen in die erste Mehrfachauswahl.
   */
  private async options(
    user: AuthUser,
    databaseId: string,
    cols: Columns,
    tasks: QuickTask[],
  ): Promise<(task: QuickTask) => Record<string, string | string[]>> {
    const same = (a: string, b: string) => slug(a) === slug(b);
    const known = (tag: string) => {
      for (const p of cols.tags) {
        const o = optionsOf(p).find((x) => same(x.name, tag));
        if (o) return { p, id: o.id };
      }
      return null;
    };
    const missing = tasks
      .flatMap((t) => t.tags)
      .filter((t, i, all) => !known(t) && all.findIndex((x) => same(x, t)) === i);
    const added = new Map<string, { p: LoadedProperty; id: string }>();
    const home = cols.tags.find((p) => p.type === 'multi_select') ?? cols.tags[0];
    if (missing.length && home) {
      const fresh = missing.map((name) => ({ id: randomUUID(), name, color: 'default' as const }));
      await this.databases.updateProperty(
        user,
        databaseId,
        home.id,
        parse(updatePropertySchema, {
          config: { ...(home.config as object), options: [...optionsOf(home), ...fresh] },
        }),
      );
      for (const o of fresh) added.set(slug(o.name), { p: home, id: o.id });
    }
    return (task) => {
      const values: Record<string, string | string[]> = {};
      for (const tag of task.tags) {
        const hit = known(tag) ?? added.get(slug(tag));
        if (!hit) continue;
        if (hit.p.type === 'select') values[hit.p.id] ??= hit.id;
        else values[hit.p.id] = [...((values[hit.p.id] as string[] | undefined) ?? []), hit.id];
      }
      if (task.priority && cols.priority) {
        const options = optionsOf(cols.priority);
        const o = options.find((x) => PRIORITY_OPTIONS[task.priority!].test(x.name.trim()));
        if (o) values[cols.priority.id] = cols.priority.type === 'select' ? o.id : [o.id];
      }
      return values;
    };
  }

  /** Gewählte Datenbank, solange es sie gibt und der Nutzer hineinschreiben darf */
  private async target(userId: string, workspaceId: string): Promise<string | null> {
    const t = await this.prisma.client.quickCaptureTarget.findUnique({
      where: { userId_workspaceId: { userId, workspaceId } },
      select: { databaseId: true, database: { select: { page: { select: { deletedAt: true } } } } },
    });
    if (!t || t.database.page.deletedAt) return null;
    return atLeast(await this.perms.level(userId, t.databaseId), 'edit') ? t.databaseId : null;
  }

  private async requireTarget(user: AuthUser, workspaceId: string): Promise<string> {
    const found = await this.target(user.id, workspaceId);
    if (found) return found;
    const key = `${user.id}:${workspaceId}`;
    const running =
      this.creating.get(key) ??
      this.createList(user, workspaceId).finally(() => this.creating.delete(key));
    this.creating.set(key, running);
    return running;
  }

  /** Eigene private Liste mit allen Spalten, die die Schnellerfassung füllen kann */
  private async createList(user: AuthUser, workspaceId: string): Promise<string> {
    const de = (user.locale ?? 'de') !== 'en';
    const db = await this.databases.create(
      user,
      workspaceId,
      parse(createDatabaseSchema, { scope: 'PRIVATE', title: de ? 'Aufgaben' : 'Tasks' }),
    );
    const add = (name: string, type: string, config?: object) =>
      this.databases.createProperty(
        user,
        db.id,
        parse(createPropertySchema, { name, type, ...(config ? { config } : {}) }),
      );
    // "Tags" bringt jede Datenbank mit; hier soll die Spalte hinten stehen
    const tags = db.properties.find((p) => p.type === 'multi_select');
    if (tags) await this.databases.deleteProperty(user, db.id, tags.id);
    await add(de ? 'Fällig' : 'Due', 'date');
    await add(de ? 'Erledigt' : 'Done', 'checkbox');
    const levels = de ? ['Hoch', 'Mittel', 'Niedrig'] : ['High', 'Medium', 'Low'];
    await add(de ? 'Priorität' : 'Priority', 'select', {
      options: levels.map((name, i) => ({
        id: randomUUID(),
        name,
        color: ['red', 'yellow', 'blue'][i],
      })),
    });
    await add('Tags', 'multi_select');
    await this.remember(user.id, workspaceId, db.id);
    return db.id;
  }

  private remember(userId: string, workspaceId: string, databaseId: string) {
    return this.prisma.client.quickCaptureTarget.upsert({
      where: { userId_workspaceId: { userId, workspaceId } },
      create: { userId, workspaceId, databaseId },
      update: { databaseId },
    });
  }
}

/** "#informatik-ag" trifft die Option "Informatik AG" */
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\s_/-]+/g, '-')
    .replace(/^-|-$/g, '');

function dateValue(task: QuickTask, timeZone: string): DateValue {
  const at = (day: string, time: string) => {
    const [h, m] = time.split(':').map(Number) as [number, number];
    return new Date(zonedTime(day, h, m, timeZone)).toISOString();
  };
  const day = task.day!;
  if (!task.time) return { start: day, end: null, hasTime: false, timeZone: null };
  const overnight = task.endTime !== null && task.endTime <= task.time;
  return {
    start: at(day, task.time),
    end: task.endTime ? at(overnight ? addDays(day, 1) : day, task.endTime) : null,
    hasTime: true,
    timeZone: null,
  };
}
