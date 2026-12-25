import { Injectable } from '@nestjs/common';
import { Prisma } from '@jotion/db';
import { valueDay } from '@jotion/query';
import {
  dateValueMs,
  parsePropertyConfig,
  type DateValue,
  type PageIcon,
  type StatusConfig,
} from '@jotion/shared';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

const DAY_MS = 86_400_000;
/** Checkbox-Spalten mit diesen Namen gelten als "erledigt" */
const DONE_NAME = /^(erledigt|fertig|abgeschlossen|done|completed?)$/i;

export interface CheckColumn {
  propertyId: string;
  on: string | boolean;
  off: string | boolean | null;
}
export interface DoneColumns {
  /** Spalte zum Abhaken je Datenbank */
  byDatabase: Map<string, CheckColumn>;
  checkboxes: string[];
  options: string[];
}

export interface DateRow {
  rowId: string;
  title: string;
  icon: PageIcon | null;
  databaseId: string;
  databaseTitle: string;
  propertyId: string;
  propertyName: string;
  date: DateValue;
  day: string;
  endDay: string;
  done: boolean;
  check: CheckColumn | null;
  editedAt: Date;
}

/** Bedingung "Zeile p ist erledigt" */
export const doneSql = (cols: DoneColumns): Prisma.Sql => Prisma.sql`EXISTS (
  SELECT 1 FROM property_values dv WHERE dv.row_id = p.id
     AND ((dv.property_id = ANY(${cols.checkboxes}::uuid[]) AND dv.v_bool)
          OR dv.v_option_ids && ${cols.options}::uuid[]))`;

/** Ist nur die Zeile geteilt, verrät sie den Namen ihrer Datenbank d nicht */
export const databaseTitleSql = (userId: string): Prisma.Sql =>
  Prisma.sql`CASE WHEN ${PermissionService.visibleSql(userId, 'd')} THEN d.title ELSE '' END`;

/** Datenbanken d aus dem Bereich Schule weglassen */
export const withoutSchoolSql = (parts: ('lessons' | 'holidays')[]): Prisma.Sql =>
  Prisma.sql`AND NOT EXISTS (
    SELECT 1 FROM school_areas s, unnest(${parts}::text[]) r
     WHERE s.workspace_id = d.workspace_id AND s.databases->>r = d.id::text)`;

/** Gespeicherte Werte einer Datumsspalte als Datum mit den Kalendertagen in der Zeitzone */
export function storedDate(
  v: { start: Date; end: Date | null; has_time: boolean | null },
  timeZone: string,
): { date: DateValue; day: string; endDay: string } {
  const hasTime = Boolean(v.has_time);
  const fmt = (d: Date) => (hasTime ? d.toISOString() : d.toISOString().slice(0, 10));
  const date: DateValue = {
    start: fmt(v.start),
    end: v.end ? fmt(v.end) : null,
    hasTime,
    timeZone: null,
  };
  const dayOf = (s: string) => valueDay(dateValueMs(s, hasTime), hasTime, timeZone);
  return { date, day: dayOf(date.start), endDay: dayOf(date.end ?? date.start) };
}

/**
 * Zeilen mit Datum aus allen sichtbaren Datenbanken eines Workspace und ob sie erledigt sind.
 * Gemeinsame Grundlage für die Karten "Anstehend" und "Überfällig", "Mein Tag" und Kalender-Abos.
 * Die Mitgliedschaft im Workspace prüft der Aufrufer.
 */
@Injectable()
export class DateRowsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Was als erledigt zählt: Status in der Gruppe "Erledigt" oder angehakte Checkbox
   * "Erledigt"/"Done".
   */
  async doneColumns(workspaceId: string): Promise<DoneColumns> {
    const props = await this.prisma.client.$queryRaw<
      { id: string; database_id: string; type: string; name: string; config: unknown }[]
    >`
      SELECT dp.id::text, dp.database_id::text, dp.type::text AS type, dp.name, dp.config
        FROM db_properties dp JOIN pages d ON d.id = dp.database_id AND d.deleted_at IS NULL
       WHERE d.workspace_id = ${workspaceId}::uuid AND dp.type IN ('status', 'checkbox')
       ORDER BY dp.type DESC, dp.position COLLATE "C"`;
    const out: DoneColumns = { byDatabase: new Map(), checkboxes: [], options: [] };
    // Checkboxen vor Status: eine Spalte "Erledigt" ist eindeutiger
    for (const p of [...props].sort((a, b) => a.type.localeCompare(b.type))) {
      if (p.type === 'checkbox') {
        if (!DONE_NAME.test(p.name.trim())) continue;
        out.checkboxes.push(p.id);
        if (!out.byDatabase.has(p.database_id))
          out.byDatabase.set(p.database_id, { propertyId: p.id, on: true, off: false });
        continue;
      }
      try {
        const { options } = parsePropertyConfig('status', p.config) as StatusConfig;
        const complete = options.filter((o) => o.group === 'complete');
        out.options.push(...complete.map((o) => o.id));
        const open = options.find((o) => o.group === 'todo') ?? options.find((o) => o.group);
        if (complete[0] && !out.byDatabase.has(p.database_id))
          out.byDatabase.set(p.database_id, {
            propertyId: p.id,
            on: complete[0].id,
            off: open && open.group !== 'complete' ? open.id : null,
          });
      } catch {
        /* ungültige Konfiguration ignorieren */
      }
    }
    return out;
  }

  /** Zeilen, deren Datum den Zeitraum [from, to] berührt (Kalendertage in der Zeitzone). */
  async find(
    userId: string,
    workspaceId: string,
    opts: {
      from: string;
      to: string;
      timeZone: string;
      limit: number;
      /** Neueste zuerst (bei Überfälligem zählt das Jüngste) */
      newestFirst?: boolean;
      /** Nur offene Zeilen */
      open?: boolean;
      /** Nur Datenbanken mit einer Spalte zum Abhaken */
      tasksOnly?: boolean;
      databaseId?: string;
      /** Bereich Schule: Stunden und Ferien (zeigt der Stundenplan selbst) weglassen */
      without?: ('lessons' | 'holidays')[];
    },
  ): Promise<DateRow[]> {
    // Großzügiges Zeitfenster in UTC, genaue Tage danach in der Zeitzone
    const from = new Date(Date.parse(`${opts.from}T00:00:00Z`) - DAY_MS);
    const to = new Date(Date.parse(`${opts.to}T00:00:00Z`) + 2 * DAY_MS);
    const cols = await this.doneColumns(workspaceId);
    const done = doneSql(cols);
    const rows = await this.prisma.client.$queryRaw<
      {
        row_id: string;
        title: string;
        icon: PageIcon | null;
        edited_at: Date;
        database_id: string;
        database_title: string;
        property_id: string;
        property_name: string;
        start: Date;
        end: Date | null;
        has_time: boolean | null;
        done: boolean;
      }[]
    >`
      SELECT p.id::text AS row_id, p.title, p.icon, p.last_edited_at AS edited_at,
             d.id::text AS database_id, ${databaseTitleSql(userId)} AS database_title,
             dp.id::text AS property_id, dp.name AS property_name,
             v.v_date_start AS start, v.v_date_end AS "end", v.v_date_has_time AS has_time,
             ${done} AS done
        FROM property_values v
        JOIN db_properties dp ON dp.id = v.property_id AND dp.type = 'date'
        JOIN pages p ON p.id = v.row_id AND p.deleted_at IS NULL AND p.archived_at IS NULL
        JOIN pages d ON d.id = p.database_id AND d.deleted_at IS NULL
       WHERE p.workspace_id = ${workspaceId}::uuid AND p.kind = 'DATABASE_ROW'
         AND ${PermissionService.visibleSql(userId)}
         AND v.v_date_start < ${to} AND COALESCE(v.v_date_end, v.v_date_start) >= ${from}
         ${opts.open ? Prisma.sql`AND NOT ${done}` : Prisma.empty}
         ${opts.databaseId ? Prisma.sql`AND d.id = ${opts.databaseId}::uuid` : Prisma.empty}
         ${opts.tasksOnly ? Prisma.sql`AND d.id = ANY(${[...cols.byDatabase.keys()]}::uuid[])` : Prisma.empty}
         ${opts.without?.length ? withoutSchoolSql(opts.without) : Prisma.empty}
       ORDER BY v.v_date_start ${opts.newestFirst ? Prisma.sql`DESC` : Prisma.sql`ASC`}, p.id
       LIMIT ${opts.limit}`;
    return rows
      .map((r) => ({
        rowId: r.row_id,
        title: r.title,
        icon: r.icon,
        databaseId: r.database_id,
        databaseTitle: r.database_title,
        propertyId: r.property_id,
        propertyName: r.property_name,
        ...storedDate(r, opts.timeZone),
        done: r.done,
        check: cols.byDatabase.get(r.database_id) ?? null,
        editedAt: r.edited_at,
      }))
      .filter((r) => r.endDay >= opts.from && r.day <= opts.to);
  }
}
