import type { RowDto } from '@jotion/shared';

export interface NestedRow {
  row: RowDto;
  depth: number;
  /** Anzahl der geladenen Unterelemente */
  childCount: number;
  expanded: boolean;
}

/** Eltern-ID einer Zeile aus der Selbstrelation (erste verknüpfte Zeile) */
export function parentOf(row: RowDto, propertyId: string): string | null {
  const v = row.values[propertyId];
  return Array.isArray(v) && typeof v[0] === 'string' ? v[0] : null;
}

/**
 * Schachtelt geladene Zeilen nach ihrer Eltern-Relation. Zeilen, deren Eltern nicht geladen
 * (oder herausgefiltert) sind, stehen oben. Die Reihenfolge innerhalb einer Ebene bleibt die der
 * Abfrage (Sortierung, manuelle Reihenfolge). Zyklen (A unter B unter A) brechen ab.
 */
export function nestRows(
  rows: RowDto[],
  propertyId: string,
  expanded: ReadonlySet<string>,
): NestedRow[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ids = new Set(byId.keys());
  const children = new Map<string, RowDto[]>();
  const roots: RowDto[] = [];
  for (const r of rows) {
    const parent = parentOf(r, propertyId);
    if (parent && parent !== r.id && ids.has(parent)) {
      const list = children.get(parent) ?? [];
      list.push(r);
      children.set(parent, list);
    } else roots.push(r);
  }
  const out: NestedRow[] = [];
  const placed = new Set<string>();
  const walk = (list: RowDto[], depth: number) => {
    for (const row of list) {
      if (placed.has(row.id)) continue;
      placed.add(row.id);
      const kids = children.get(row.id) ?? [];
      const open = expanded.has(row.id);
      out.push({ row, depth, childCount: kids.length, expanded: open });
      if (open) walk(kids, depth + 1);
    }
  };
  walk(roots, 0);
  // Zeilen in einem Zyklus haben keine Wurzel: oben anhängen statt verschwinden lassen
  for (const r of rows) if (!placed.has(r.id) && !isBelowPlaced(r)) walk([r], 0);
  return out;

  function isBelowPlaced(r: RowDto): boolean {
    // Unterelement eines eingeklappten, sichtbaren Eltern-Eintrags: bleibt verborgen
    let cur: string | null = parentOf(r, propertyId);
    const seen = new Set<string>([r.id]);
    while (cur && ids.has(cur) && !seen.has(cur)) {
      if (placed.has(cur)) return true;
      seen.add(cur);
      cur = parentOf(byId.get(cur)!, propertyId);
    }
    return false;
  }
}

export type TableLine =
  ({ kind: 'row' } & NestedRow) | { kind: 'add'; parentId: string; depth: number };

/** Hängt hinter die Kinder jedes aufgeklappten Eintrags eine Zeile "Neues Unterelement" an. */
export function withAddLines(nested: NestedRow[]): TableLine[] {
  const out: TableLine[] = [];
  const open: NestedRow[] = [];
  const close = (depth: number) => {
    while (open.length && open.at(-1)!.depth >= depth) {
      const p = open.pop()!;
      out.push({ kind: 'add', parentId: p.row.id, depth: p.depth + 1 });
    }
  };
  for (const n of nested) {
    close(n.depth);
    out.push({ kind: 'row', ...n });
    if (n.expanded) open.push(n);
  }
  close(0);
  return out;
}
