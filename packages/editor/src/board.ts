import * as Y from 'yjs';
import type { PmNode } from './projection';
import { fileIdFromUrl } from './urls';

/**
 * Whiteboard: eine Seite mit settings.board. Ihre Elemente liegen im Yjs-Dokument der Seite in
 * einer eigenen Y.Map (Element-ID → Y.Map mit den Eigenschaften), neben dem Textinhalt. So gelten
 * Rechte, Echtzeit, Versionen und Papierkorb der Seite ohne eigene Logik.
 */
export const BOARD_MAP = 'board';

export const BOARD_TYPES = [
  'note',
  'text',
  'shape',
  'pen',
  'line',
  'image',
  'page',
  'frame',
] as const;
export type BoardElementType = (typeof BOARD_TYPES)[number];
export const BOARD_COLORS = [
  'default',
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
] as const;
export type BoardColor = (typeof BOARD_COLORS)[number];
export const BOARD_SHAPES = ['rect', 'round', 'ellipse', 'diamond'] as const;
export type BoardShape = (typeof BOARD_SHAPES)[number];
export const BOARD_SIZES = ['s', 'm', 'l', 'xl'] as const;
export type BoardSize = (typeof BOARD_SIZES)[number];
export const BOARD_ARROWS = ['none', 'end', 'both'] as const;
export type BoardArrow = (typeof BOARD_ARROWS)[number];

export interface BoardElement {
  id: string;
  type: BoardElementType;
  /** Linke obere Ecke; bei Linien der Anfang */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Ebene: größere Zahl liegt oben */
  z: number;
  color: BoardColor;
  /** Schriftgröße, bei Stift und Linien die Stärke */
  size: BoardSize;
  text: string;
  shape?: BoardShape;
  /** Formen: farbig gefüllt */
  fill?: boolean;
  /** Text: Breite von Hand gesetzt, sonst richtet sie sich nach dem Inhalt */
  wrap?: boolean;
  /** Stift: Punkte als [x, y, Druck, …] relativ zur Ecke */
  pts?: number[];
  /** Stift: Textmarker (breit und durchscheinend) */
  marker?: boolean;
  /** Linie: Ende und die Elemente, an denen Anfang und Ende haften */
  x2?: number;
  y2?: number;
  from?: string;
  to?: string;
  arrow?: BoardArrow;
  curve?: boolean;
  dash?: boolean;
  src?: string;
  pageId?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_RE = /^[\w-]{1,64}$/;
const MAX_COORD = 1_000_000;
const MAX_POINTS = 30_000;
const MAX_TEXT = 20_000;

const num = (v: unknown, fallback = 0) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(MAX_COORD, Math.max(-MAX_COORD, v))
    : fallback;
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;

/** Prüft fremde Daten (andere Clients, Zwischenablage, API) und ergänzt Fehlendes; null, wenn unbrauchbar. */
export function readElement(id: string, raw: Record<string, unknown>): BoardElement | null {
  if (!ID_RE.test(id) || !BOARD_TYPES.includes(raw.type as BoardElementType)) return null;
  const el: BoardElement = {
    id,
    type: raw.type as BoardElementType,
    x: num(raw.x),
    y: num(raw.y),
    w: Math.max(0, num(raw.w)),
    h: Math.max(0, num(raw.h)),
    z: num(raw.z),
    color: oneOf(BOARD_COLORS, raw.color, 'default'),
    size: oneOf(BOARD_SIZES, raw.size, 'm'),
    text: typeof raw.text === 'string' ? raw.text.slice(0, MAX_TEXT) : '',
  };
  switch (el.type) {
    case 'shape':
      el.shape = oneOf(BOARD_SHAPES, raw.shape, 'round');
      el.fill = raw.fill !== false;
      break;
    case 'text':
      if (raw.wrap === true) el.wrap = true;
      break;
    case 'pen':
      if (!Array.isArray(raw.pts) || raw.pts.length < 3) return null;
      el.pts = raw.pts
        .slice(0, Math.min(MAX_POINTS, raw.pts.length - (raw.pts.length % 3)))
        .map((v) => num(v));
      if (raw.marker === true) el.marker = true;
      break;
    case 'line':
      el.x2 = num(raw.x2, el.x);
      el.y2 = num(raw.y2, el.y);
      el.arrow = oneOf(BOARD_ARROWS, raw.arrow, 'end');
      if (raw.curve === true) el.curve = true;
      if (raw.dash === true) el.dash = true;
      if (typeof raw.from === 'string' && ID_RE.test(raw.from)) el.from = raw.from;
      if (typeof raw.to === 'string' && ID_RE.test(raw.to)) el.to = raw.to;
      break;
    case 'image': {
      // Nur eigene Dateien: fremde Adressen würden beim Öffnen des Boards aufgerufen
      const file = fileIdFromUrl(raw.src);
      if (!file) return null;
      el.src = `/api/files/${file}`;
      break;
    }
    case 'page':
      if (typeof raw.pageId !== 'string' || !UUID_RE.test(raw.pageId)) return null;
      el.pageId = raw.pageId.toLowerCase();
      break;
  }
  return el;
}

/** Von unten nach oben; Rahmen liegen immer hinter allem anderen */
export const byLayer = (a: BoardElement, b: BoardElement) =>
  Number(b.type === 'frame') - Number(a.type === 'frame') ||
  a.z - b.z ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export const boardMap = (doc: Y.Doc): Y.Map<unknown> => doc.getMap(BOARD_MAP);

export function elementFromMap(id: string, value: unknown): BoardElement | null {
  return value instanceof Y.Map ? readElement(id, value.toJSON() as Record<string, unknown>) : null;
}

export function boardElements(doc: Y.Doc): BoardElement[] {
  const out: BoardElement[] = [];
  boardMap(doc).forEach((v, id) => {
    const el = elementFromMap(id, v);
    if (el) out.push(el);
  });
  return out.sort(byLayer);
}

/** Elemente eintragen (vorhandene mit gleicher ID werden ersetzt) */
export function putElements(doc: Y.Doc, elements: BoardElement[]): void {
  const map = boardMap(doc);
  for (const el of elements) {
    const m = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(el))
      if (k !== 'id' && v !== undefined && v !== '') m.set(k, v);
    map.set(el.id, m);
  }
}

/** Alle Elemente durch die eines anderen Dokuments ersetzen (Version wiederherstellen) */
export function replaceBoard(doc: Y.Doc, source: Y.Doc): void {
  const next = boardElements(source);
  const keep = new Set(next.map((e) => e.id));
  const map = boardMap(doc);
  for (const id of [...map.keys()]) if (!keep.has(id)) map.delete(id);
  const now = new Map(boardElements(doc).map((e) => [e.id, JSON.stringify(e)]));
  putElements(
    doc,
    next.filter((e) => now.get(e.id) !== JSON.stringify(e)),
  );
}

/** Seitenkarten beim Kopieren auf die kopierten Seiten umsetzen; andere Seiten bleiben */
export function remapBoard(doc: Y.Doc, map: Map<string, string>): void {
  boardMap(doc).forEach((v) => {
    if (!(v instanceof Y.Map)) return;
    const target = map.get(String(v.get('pageId') ?? '').toLowerCase());
    if (target) v.set('pageId', target);
  });
}

/** Lesereihenfolge: zeilenweise von oben links */
const reading = (a: BoardElement, b: BoardElement) =>
  Math.round(a.y / 80) - Math.round(b.y / 80) || a.x - b.x;

/** Inhalt als normale Blöcke (Markdown, HTML, KI-Programme): Rahmen als Überschrift mit ihrem Inhalt */
export function boardToPm(doc: Y.Doc): PmNode[] {
  const all = boardElements(doc);
  const frames = all.filter((e) => e.type === 'frame').sort(reading);
  const rest = all.filter((e) => e.type !== 'frame').sort(reading);
  const out: PmNode[] = [];
  const add = (el: BoardElement) => {
    if (el.type === 'image')
      out.push({ type: 'image', attrs: { id: el.id, src: el.src, caption: el.text || null } });
    else if (el.type === 'page')
      out.push({ type: 'pageLink', attrs: { id: el.id, pageId: el.pageId } });
    else if (el.text.trim())
      out.push({
        type: 'paragraph',
        attrs: { id: el.id },
        content: el.text
          .trim()
          .split('\n')
          .flatMap((line, i): PmNode[] => [
            ...(i ? [{ type: 'hardBreak' }] : []),
            ...(line ? [{ type: 'text', text: line }] : []),
          ]),
      });
  };
  const inside = (f: BoardElement, e: BoardElement) => {
    const cx = e.x + e.w / 2;
    const cy = e.y + e.h / 2;
    return cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h;
  };
  const used = new Set<string>();
  for (const f of frames) {
    if (f.text.trim())
      out.push({
        type: 'heading',
        attrs: { id: f.id, level: 2 },
        content: [{ type: 'text', text: f.text.trim().replace(/\s*\n\s*/g, ' ') }],
      });
    for (const e of rest)
      if (!used.has(e.id) && inside(f, e)) {
        used.add(e.id);
        add(e);
      }
  }
  for (const e of rest) if (!used.has(e.id)) add(e);
  return out;
}
