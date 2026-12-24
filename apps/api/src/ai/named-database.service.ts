import { Inject, Injectable } from '@nestjs/common';
import {
  DATE_RANGES,
  effectiveType,
  isReadonlyType,
  isSortable,
  operatorsFor,
  RELATIVE_DATES,
  type DatabaseDto,
  type FilterCondition,
  type FilterGroup,
  type FilterOperator,
  type PropertyDto,
  type PropertyType,
  type RowDto,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { AppError } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { SERVER_ENV } from '../config/config.module';
import { DatabasesService } from '../databases/databases.service';
import { RowsService } from '../databases/rows.service';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { csvCell, parseDateRange } from '../transfer/transfer.service';
import { pageHref } from './page-markdown.service';

export interface NamedFilter {
  property: string;
  operator?: string;
  value?: string | number | boolean;
}
type Values = Record<string, unknown>;

const invalid = (message: string) => new AppError('validation_failed', message);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const options = (p: PropertyDto) =>
  (p.config as { options?: { id: string; name: string; group?: string }[] }).options ?? [];
const list = (v: unknown): unknown[] => (v === null ? [] : Array.isArray(v) ? v : [v]);

/** Datenbanken mit Namen statt IDs ansprechen (Spalten, Optionen, Personen, verknüpfte Zeilen). */
@Injectable()
export class NamedDatabaseService {
  constructor(
    private readonly databases: DatabasesService,
    private readonly rows: RowsService,
    private readonly prisma: PrismaService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  async schema(user: AuthUser, databaseId: string) {
    const db = await this.open(user, databaseId);
    return {
      id: db.id,
      title: db.title,
      url: this.url(db.workspaceId, db.id),
      can_edit: db.canEdit,
      properties: db.properties
        .filter((p) => p.type !== 'button')
        .map((p) => ({
          name: p.name,
          type: p.type,
          ...(isReadonlyType(p.type) ? { read_only: true } : {}),
          ...(options(p).length ? { options: options(p).map((o) => o.name) } : {}),
          ...(p.type === 'relation'
            ? {
                target_database_id: (p.config as { targetDatabaseId: string }).targetDatabaseId,
              }
            : {}),
          filter_operators: operatorsFor(effectiveType(p.type, p.config)),
        })),
      views: db.views.map((v) => ({ id: v.id, name: v.name, type: v.type })),
    };
  }

  async query(
    user: AuthUser,
    databaseId: string,
    input: {
      filters?: NamedFilter[];
      match?: 'all' | 'any';
      sorts?: { property: string; direction?: 'asc' | 'desc' }[];
      search?: string;
      viewId?: string;
      limit: number;
      cursor?: string;
    },
  ) {
    const db = await this.open(user, databaseId);
    const filter: FilterGroup | undefined = input.filters?.length
      ? {
          type: 'group',
          op: input.match === 'any' ? 'or' : 'and',
          children: await Promise.all(input.filters.map((f) => this.condition(user, db, f))),
        }
      : undefined;
    const sorts = input.sorts?.map((s) => {
      const p = this.property(db, s.property);
      if (!isSortable(p.type)) throw invalid(`Nach "${p.name}" lässt sich nicht sortieren`);
      return { propertyId: p.id, direction: s.direction ?? ('asc' as const) };
    });
    const res = await this.rows.query(user, databaseId, {
      // Ohne Ansicht zählen nur die eigenen Angaben
      ...(input.viewId ? { viewId: input.viewId } : {}),
      ...(filter ? { filter } : {}),
      ...(sorts ? { sorts } : {}),
      ...(input.search ? { search: input.search } : {}),
      timeZone: this.env.JOTION_TIMEZONE,
      limit: input.limit,
      cursor: input.cursor ?? null,
    });
    return {
      total: res.total,
      rows: await this.present(db, res.rows),
      next_cursor: res.nextCursor,
    };
  }

  async createRow(user: AuthUser, databaseId: string, title: string | undefined, values: Values) {
    const db = await this.open(user, databaseId);
    const v = await this.toIds(user, db, values);
    const row = await this.rows.create(user, databaseId, {
      title: title ?? v.title,
      values: v.values,
    });
    return (await this.present(db, [row]))[0]!;
  }

  async updateRow(
    user: AuthUser,
    databaseId: string,
    rowId: string,
    title: string | undefined,
    values: Values,
  ) {
    const db = await this.open(user, databaseId);
    const v = await this.toIds(user, db, values);
    const t = title ?? v.title;
    const row = await this.rows.update(user, databaseId, rowId, {
      ...(t !== undefined ? { title: t } : {}),
      values: v.values,
    });
    return (await this.present(db, [row]))[0]!;
  }

  /** Eigenschaften einer einzelnen Zeile (beim Lesen ihrer Seite) */
  async rowProperties(user: AuthUser, databaseId: string, rowId: string) {
    const db = await this.open(user, databaseId);
    return (await this.present(db, [await this.rows.get(user, databaseId, rowId)]))[0]!.properties;
  }

  // ---------------------------------------------------------------- Ausgabe

  private async present(db: DatabaseDto, rows: RowDto[]) {
    const props = db.properties.filter((p) => p.type !== 'button' && p.type !== 'title');
    const people = new Set<string>();
    for (const r of rows) {
      people.add(r.createdById).add(r.lastEditedById);
      for (const p of props)
        if (p.type === 'person') for (const id of list(r.values[p.id] ?? null)) people.add(`${id}`);
    }
    const users = people.size
      ? await this.prisma.client.user.findMany({
          where: { id: { in: [...people] } },
          select: { id: true, name: true, email: true },
        })
      : [];
    const names = new Map(users.map((u) => [u.id, u.name || u.email]));
    return rows.map((r) => {
      const properties: Record<string, unknown> = {};
      for (const p of props) {
        const v = r.values[p.id];
        if (p.type === 'checkbox') properties[p.name] = v === true;
        else if (typeof v === 'number' && p.type !== 'unique_id') properties[p.name] = v;
        else if (p.type === 'relation')
          properties[p.name] = list(v ?? null).map((id) => ({
            id,
            title: r.refs?.[String(id)]?.title ?? null,
          }));
        else {
          const text = csvCell(p, r, (id) => names.get(id) ?? id);
          properties[p.name] = text === '' ? null : text;
        }
      }
      return { id: r.id, title: r.title, url: this.url(db.workspaceId, r.id), properties };
    });
  }

  private url(workspaceId: string, pageId: string): string {
    return new URL(pageHref(workspaceId, pageId), this.env.JOTION_PUBLIC_URL).href;
  }

  // ---------------------------------------------------------------- Eingabe

  private async open(user: AuthUser, databaseId: string): Promise<DatabaseDto> {
    const db = await this.databases.get(user, databaseId);
    if (db.deleted) throw new AppError('conflict', 'Datenbank liegt im Papierkorb');
    if (db.sourceMissing) throw invalid('Die Quelle dieser Datenbank ist nicht verfügbar');
    return db;
  }

  private property(db: DatabaseDto, name: string): PropertyDto {
    const p =
      db.properties.find((x) => x.name === name) ??
      db.properties.find((x) => same(x.name, name)) ??
      db.properties.find((x) => x.id === name) ??
      (same(name, 'title') ? db.properties.find((x) => x.type === 'title') : undefined);
    if (!p)
      throw invalid(
        `Spalte "${name}" gibt es nicht. Vorhanden: ${db.properties.map((x) => x.name).join(', ')}`,
      );
    return p;
  }

  private option(p: PropertyDto, v: unknown): string {
    const o = options(p).find((x) => same(x.name, String(v)) || x.id === v);
    if (!o)
      throw invalid(
        `Option "${String(v)}" gibt es in "${p.name}" nicht. Vorhanden: ${options(p)
          .map((x) => x.name)
          .join(', ')}`,
      );
    return o.id;
  }

  private async person(user: AuthUser, db: DatabaseDto, v: unknown): Promise<string> {
    if (same(String(v), 'me')) return user.id;
    const members = await this.prisma.client.workspaceMember.findMany({
      where: { workspaceId: db.workspaceId },
      select: { user: { select: { id: true, name: true, email: true } } },
    });
    const hits = members.filter(
      ({ user: u }) => u.id === v || same(u.name, String(v)) || same(u.email, String(v)),
    );
    if (hits.length !== 1)
      throw invalid(
        hits.length ? `"${String(v)}" ist nicht eindeutig` : `Person "${String(v)}" nicht gefunden`,
      );
    return hits[0]!.user.id;
  }

  /** Verknüpfte Zeile über ID oder genauen Titel */
  private async relatedRow(user: AuthUser, p: PropertyDto, v: unknown): Promise<string> {
    const value =
      v && typeof v === 'object' && 'id' in v ? String((v as { id: unknown }).id) : String(v);
    const target = (p.config as { targetDatabaseId: string }).targetDatabaseId;
    const rows = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT p.id::text FROM pages p
       WHERE p.database_id = ${target}::uuid AND p.kind = 'DATABASE_ROW' AND p.deleted_at IS NULL
         AND (p.id::text = ${value.toLowerCase()} OR lower(p.title) = lower(${value.trim()}))
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.id LIMIT 2`;
    if (rows.length !== 1)
      throw invalid(
        rows.length
          ? `"${value}" kommt in der verknüpften Datenbank mehrfach vor, bitte die ID angeben`
          : `"${value}" gibt es in der verknüpften Datenbank von "${p.name}" nicht`,
      );
    return rows[0]!.id;
  }

  private date(p: PropertyDto, v: unknown) {
    const o = v as { start?: unknown; end?: unknown } | null;
    const text =
      o && typeof o === 'object'
        ? [o.start, o.end].filter(Boolean).map(String).join(' → ')
        : String(v);
    const d = parseDateRange(text, this.env.JOTION_TIMEZONE);
    if (!d || (/→/.test(text) && !d.end))
      throw invalid(
        `"${text}" ist kein gültiges Datum für "${p.name}" (JJJJ-MM-TT, mit Uhrzeit JJJJ-MM-TTTHH:MM)`,
      );
    // Beginn und Ende müssen beide eine Uhrzeit haben oder beide nicht
    if (d.end && d.hasTime !== d.end.includes('T'))
      throw invalid(`"${p.name}": Beginn und Ende bitte beide mit oder beide ohne Uhrzeit`);
    return { start: d.start, end: d.end, hasTime: d.hasTime, timeZone: null };
  }

  private async toIds(user: AuthUser, db: DatabaseDto, input: Values) {
    const values: Values = {};
    let title: string | undefined;
    for (const [name, raw] of Object.entries(input)) {
      const p = this.property(db, name);
      const v = raw === undefined || raw === '' ? null : raw;
      if (p.type === 'title') {
        title = String(v ?? '');
        continue;
      }
      if (isReadonlyType(p.type)) throw invalid(`"${p.name}" lässt sich nicht ändern`);
      values[p.id] = await this.value(user, db, p, v);
    }
    return { title, values };
  }

  private async value(
    user: AuthUser,
    db: DatabaseDto,
    p: PropertyDto,
    v: unknown,
  ): Promise<unknown> {
    switch (p.type) {
      case 'select':
      case 'status':
        return v === null ? null : this.option(p, v);
      case 'multi_select':
        return list(v).map((x) => this.option(p, x));
      case 'person':
        return Promise.all(list(v).map((x) => this.person(user, db, x)));
      case 'relation':
        return Promise.all(list(v).map((x) => this.relatedRow(user, p, x)));
      case 'date':
        return v === null ? null : this.date(p, v);
      case 'checkbox':
        if (v === null || typeof v === 'boolean') return v === true;
        throw invalid(`"${p.name}" erwartet true oder false`);
      case 'number': {
        if (v === null) return null;
        const n = typeof v === 'number' ? v : Number(String(v));
        if (!Number.isFinite(n)) throw invalid(`"${p.name}" erwartet eine Zahl`);
        return n;
      }
      case 'files':
        return list(v).map((x) =>
          typeof x === 'string'
            ? {
                type: 'external',
                url: x,
                name: x.split('/').pop()?.slice(0, 255) || x.slice(0, 255),
              }
            : x,
        );
      default:
        return v === null ? null : String(v);
    }
  }

  private async condition(user: AuthUser, db: DatabaseDto, f: NamedFilter) {
    const p = this.property(db, f.property);
    const type: PropertyType = effectiveType(p.type, p.config);
    const allowed = operatorsFor(type);
    const operator = (f.operator ?? allowed.find((x) => x === 'contains') ?? allowed[0]) as
      FilterOperator | undefined;
    if (!operator || !allowed.includes(operator))
      throw invalid(
        allowed.length
          ? `"${p.name}" kennt den Operator "${String(operator)}" nicht. Möglich: ${allowed.join(', ')}`
          : `Nach "${p.name}" lässt sich nicht filtern`,
      );
    const base = { type: 'condition' as const, propertyId: p.id, operator };
    if (operator === 'is_empty' || operator === 'is_not_empty') return base;
    const v = f.value;
    if (v === undefined || v === '') throw invalid(`Der Filter auf "${p.name}" braucht einen Wert`);
    const value = async (): Promise<FilterCondition['value']> => {
      switch (type) {
        case 'select':
        case 'status':
        case 'multi_select':
          return this.option(p, v);
        case 'person':
        case 'created_by':
        case 'last_edited_by':
          return this.person(user, db, v);
        case 'relation':
          return this.relatedRow(user, p, v);
        case 'checkbox':
          return v === true || v === 'true';
        case 'number':
        case 'unique_id': {
          const n = Number(v);
          if (!Number.isFinite(n)) throw invalid(`"${p.name}" erwartet eine Zahl`);
          return n;
        }
        case 'date':
        case 'created_time':
        case 'last_edited_time': {
          const s = String(v);
          if (operator === 'is_within') {
            if ((DATE_RANGES as readonly string[]).includes(s)) return s;
            throw invalid(`Zeitraum für "${p.name}": ${DATE_RANGES.join(', ')}`);
          }
          const preset = RELATIVE_DATES.find((r) => r === s);
          if (preset) return { kind: 'relative', preset };
          if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { kind: 'exact', date: s };
          throw invalid(`Datum für "${p.name}": JJJJ-MM-TT oder ${RELATIVE_DATES.join(', ')}`);
        }
        default:
          return String(v);
      }
    };
    return { ...base, value: await value() };
  }
}
