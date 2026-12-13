import type { PropertyDto, RowDto } from '@jotion/shared';
import { cellValue, optionsOf } from './property-meta';

const TEXT_TYPES = ['title', 'text', 'url', 'email', 'phone'];

/** Zellwert als Text für die Zwischenablage (wie in Notion: Optionen über ihren Namen). */
export function cellToText(prop: PropertyDto, row: RowDto): string {
  const v = cellValue(row, prop);
  if (v === null || v === undefined) return '';
  const name = (id: unknown) => optionsOf(prop).find((o) => o.id === id)?.name ?? '';
  switch (prop.type) {
    case 'select':
    case 'status':
      return name(v);
    case 'multi_select':
      return (v as string[]).map(name).filter(Boolean).join(', ');
    case 'date': {
      const d = v as { start: string; end: string | null };
      return d.end ? `${d.start} → ${d.end}` : d.start;
    }
    case 'checkbox':
      return v ? 'true' : 'false';
    default:
      return typeof v === 'object' ? '' : String(v);
  }
}

/**
 * Eingefügter Text als Wert der Spalte. undefined, wenn er nicht passt (dann bleibt die Zelle).
 * Optionen werden über den Namen gefunden, neue Optionen legt Einfügen nicht an.
 */
export function textToValue(prop: PropertyDto, raw: string): unknown {
  const text = raw.replace(/\r?\n$/, '');
  if (TEXT_TYPES.includes(prop.type)) {
    const one = prop.type === 'title' ? text.replace(/\s*\n\s*/g, ' ') : text;
    if (prop.type === 'title') return one;
    return one.trim() === '' ? null : one;
  }
  const t = text.trim();
  const byName = (n: string) =>
    optionsOf(prop).find((o) => o.name.toLowerCase() === n.trim().toLowerCase())?.id;
  switch (prop.type) {
    case 'number': {
      if (t === '') return null;
      const n = Number(t.replace(/\s/g, '').replace(',', '.'));
      return Number.isFinite(n) ? n : undefined;
    }
    case 'select':
    case 'status':
      return t === '' ? null : byName(t);
    case 'multi_select': {
      if (t === '') return [];
      const ids = t.split(',').map(byName);
      return ids.every(Boolean) ? [...new Set(ids)] : undefined;
    }
    case 'date': {
      const m = /^(\d{4}-\d{2}-\d{2})(?:\s*(?:→|->)\s*(\d{4}-\d{2}-\d{2}))?$/.exec(t);
      if (t === '') return null;
      return m ? { start: m[1], end: m[2] ?? null, hasTime: false, timeZone: null } : undefined;
    }
    case 'checkbox':
      return ['true', 'ja', 'yes', '1', 'x', '✓'].includes(t.toLowerCase());
    default:
      return undefined;
  }
}
