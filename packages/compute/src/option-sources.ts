import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@jotion/db';
import { MAX_OPTIONS, OPTION_COLORS, OPTION_NAME_MAX, type SelectOption } from '@jotion/shared';

/**
 * Optionen aus einer Datenbank: Auswahl-Properties mit `optionsFrom` übernehmen die Titel der
 * Zeilen einer anderen Datenbank als Optionen (z. B. die Fächerliste) und bleiben aktuell.
 *
 * - Neue Zeile: neue Option (Farben reihum), gleichnamige Option ohne Herkunft wird zugeordnet
 * - Umbenannte Zeile: die Option wird umbenannt (Werte bleiben, sie hängen an der Options-ID)
 * - Gelöschte Zeile: die Option bleibt (sie kann noch in Werten stehen), verliert nur die Herkunft
 */
export function applyOptionSource(
  options: SelectOption[],
  rows: { id: string; title: string }[],
): { options: SelectOption[]; changed: boolean } {
  const out = options.map((o) => ({ ...o }));
  let changed = false;
  const live = new Set(rows.map((r) => r.id));
  for (const o of out)
    if (o.rowId && !live.has(o.rowId)) {
      delete o.rowId;
      changed = true;
    }
  const byRow = new Map(out.filter((o) => o.rowId).map((o) => [o.rowId!, o]));
  const nameTaken = (name: string, except?: SelectOption) =>
    out.some((o) => o !== except && o.name.toLowerCase() === name.toLowerCase());
  let color = out.length;
  for (const r of rows) {
    const name = r.title.trim().slice(0, OPTION_NAME_MAX).trim();
    if (!name) continue;
    const own = byRow.get(r.id);
    if (own) {
      if (own.name !== name && !nameTaken(name, own)) {
        own.name = name;
        changed = true;
      }
      continue;
    }
    const same = out.find((o) => o.name.toLowerCase() === name.toLowerCase());
    if (same) {
      if (!same.rowId) {
        same.rowId = r.id;
        byRow.set(r.id, same);
        changed = true;
      }
      continue;
    }
    if (out.length >= MAX_OPTIONS) break;
    const created: SelectOption = {
      id: randomUUID(),
      name,
      // "default" auslassen, damit neue Optionen farbig sind
      color: OPTION_COLORS[1 + (color++ % (OPTION_COLORS.length - 1))]!,
      rowId: r.id,
    };
    out.push(created);
    byRow.set(r.id, created);
    changed = true;
  }
  return { options: out, changed };
}

interface SourceProp {
  id: string;
  database_id: string;
  config: { options?: SelectOption[]; optionsFrom?: string | null } | null;
}

/**
 * Optionen aller Properties abgleichen, die aus `sourceDatabaseId` übernehmen (oder nur das
 * Property `propertyId`). Liefert die Datenbanken, deren Schema sich geändert hat; für sie gibt es
 * ein Ereignis "database.changed", damit offene Browser die neuen Optionen sehen.
 */
export async function syncOptionSources(
  db: PrismaClient,
  filter: { sourceDatabaseId: string } | { propertyId: string },
  actorId: string | null = null,
): Promise<string[]> {
  const props =
    'propertyId' in filter
      ? await db.$queryRaw<SourceProp[]>`
          SELECT id::text, database_id::text, config FROM db_properties
           WHERE id = ${filter.propertyId}::uuid AND type IN ('select', 'multi_select')
             AND config->>'optionsFrom' IS NOT NULL`
      : await db.$queryRaw<SourceProp[]>`
          SELECT id::text, database_id::text, config FROM db_properties
           WHERE type IN ('select', 'multi_select')
             AND config->>'optionsFrom' = ${filter.sourceDatabaseId}`;
  const changedDbs = new Set<string>();
  for (const p of props) {
    const source = p.config?.optionsFrom;
    if (!source) continue;
    const rows = await db.$queryRaw<{ id: string; title: string }[]>`
      SELECT id::text, title FROM pages
       WHERE database_id = ${source}::uuid AND kind = 'DATABASE_ROW'
         AND deleted_at IS NULL AND archived_at IS NULL AND is_template = false
       ORDER BY position, id
       LIMIT ${MAX_OPTIONS}`;
    const { options, changed } = applyOptionSource(p.config?.options ?? [], rows);
    if (!changed) continue;
    await db.$executeRaw`
      UPDATE db_properties
         SET config = jsonb_set(config, '{options}', ${JSON.stringify(options)}::jsonb)
       WHERE id = ${p.id}::uuid`;
    changedDbs.add(p.database_id);
  }
  for (const databaseId of changedDbs)
    await db.$executeRaw`
      INSERT INTO change_events (workspace_id, type, entity_id, actor_id, audience_user_id, payload)
      SELECT workspace_id, 'database.changed', id, ${actorId}::uuid,
             CASE WHEN scope = 'PRIVATE' THEN owner_id ELSE NULL END, '{}'::jsonb
        FROM pages WHERE id = ${databaseId}::uuid`;
  return [...changedDbs];
}
