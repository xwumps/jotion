import type { BoardColor, BoardElement, BoardSize } from '@jotion/editor/board';
import {
  Eraser,
  Hand,
  Highlighter,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Square,
  StickyNote,
  Type,
  type LucideIcon,
} from 'lucide-react';

export type ToolId =
  'select' | 'hand' | 'pen' | 'marker' | 'eraser' | 'note' | 'text' | 'shape' | 'line' | 'frame';

/** Werkzeuge der unteren Leiste; der Rahmen steht mit Bild und Seite unter "+" */
export const BAR_TOOLS: { id: ToolId; icon: LucideIcon; key: string }[] = [
  { id: 'select', icon: MousePointer2, key: 'V' },
  { id: 'hand', icon: Hand, key: 'H' },
  { id: 'pen', icon: Pencil, key: 'P' },
  { id: 'marker', icon: Highlighter, key: 'M' },
  { id: 'eraser', icon: Eraser, key: 'E' },
  { id: 'note', icon: StickyNote, key: 'N' },
  { id: 'text', icon: Type, key: 'T' },
  { id: 'shape', icon: Square, key: 'R' },
  { id: 'line', icon: MoveUpRight, key: 'A' },
];

/** Tasten für Werkzeuge; Formen und Linien bringen ihre Art gleich mit */
export const TOOL_KEYS: Record<string, { tool: ToolId; style?: Partial<BoardElement> }> = {
  v: { tool: 'select' },
  h: { tool: 'hand' },
  p: { tool: 'pen' },
  m: { tool: 'marker' },
  e: { tool: 'eraser' },
  n: { tool: 'note' },
  t: { tool: 'text' },
  r: { tool: 'shape', style: { shape: 'round' } },
  o: { tool: 'shape', style: { shape: 'ellipse' } },
  d: { tool: 'shape', style: { shape: 'diamond' } },
  a: { tool: 'line', style: { arrow: 'end' } },
  l: { tool: 'line', style: { arrow: 'none' } },
  f: { tool: 'frame' },
};

export type Styles = Record<
  'pen' | 'marker' | 'note' | 'text' | 'shape' | 'line',
  Partial<BoardElement> & { color: BoardColor; size: BoardSize }
>;

const DEFAULTS: Styles = {
  pen: { color: 'default', size: 'm' },
  marker: { color: 'yellow', size: 'm' },
  note: { color: 'yellow', size: 'm' },
  text: { color: 'default', size: 'm' },
  shape: { color: 'blue', size: 'm', shape: 'round', fill: true },
  line: { color: 'default', size: 'm', arrow: 'end', curve: false, dash: false },
};
const KEY = 'jotion:board-styles';

/** Zuletzt benutzte Farben und Stärken je Werkzeug (nur in diesem Browser) */
export function loadStyles(): Styles {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Styles>;
    return Object.fromEntries(
      Object.entries(DEFAULTS).map(([k, v]) => [k, { ...v, ...saved[k as keyof Styles] }]),
    ) as Styles;
  } catch {
    return DEFAULTS;
  }
}

export function saveStyles(styles: Styles): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(styles));
  } catch {
    /* privater Modus */
  }
}
