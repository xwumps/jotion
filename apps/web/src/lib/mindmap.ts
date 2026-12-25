import { plainText, type DocJson } from './slides';

/** Mindmap aus dem Inhalt einer Seite: Gliederung lesen und Knoten anordnen (rein, für Tests). */
export interface MindNode {
  /** Block auf der Seite, sonst ein Pfad wie „0.2“ */
  id: string;
  blockId: string | null;
  text: string;
  /** Haken eines To-dos */
  done?: boolean;
  children: MindNode[];
}

const MAX_TEXT = 140;
const LISTS = new Set(['bulletList', 'orderedList', 'taskList']);
const ITEMS = new Set(['listItem', 'taskItem']);
const clean = (s: string) => {
  const text = s.replace(/\s+/g, ' ').trim();
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1).trimEnd()}…` : text;
};

/**
 * Überschriften, Listen und Toggles ergeben die Äste. Fließtext kommt nur mit `texts` dazu, oder
 * wenn die Seite sonst keine Gliederung hat.
 */
export function toMindmap(doc: DocJson, title: string, texts = false): MindNode {
  let n = 0;
  const make = (src: DocJson | null, text: string, extra: Partial<MindNode> = {}): MindNode => {
    const blockId = typeof src?.attrs?.id === 'string' ? src.attrs.id : null;
    return { id: blockId ?? `n${n++}`, blockId, text: clean(text), children: [], ...extra };
  };

  const blocks = (list: DocJson[], root: MindNode): void => {
    // Offene Überschriften mit ihrer Ebene; vorne steht der Knoten, unter dem alles hängt
    const stack: { level: number; node: MindNode }[] = [{ level: 0, node: root }];
    const top = () => stack.at(-1)!.node;
    const push = (node: MindNode) => {
      if (node.text || node.children.length) top().children.push(node);
    };
    for (const b of list) {
      const kids = b.content ?? [];
      if (b.type === 'heading') {
        const level = Number(b.attrs?.level ?? 1);
        const node = make(b, plainText(b));
        if (!node.text) continue;
        while (stack.at(-1)!.level >= level) stack.pop();
        top().children.push(node);
        stack.push({ level, node });
      } else if (LISTS.has(b.type ?? '')) {
        for (const item of kids) push(readItem(item));
      } else if (ITEMS.has(b.type ?? '')) push(readItem(b));
      else if (b.type === 'details') {
        const node = make(
          b,
          kids
            .filter((k) => k.type === 'detailsSummary')
            .map(plainText)
            .join(' '),
        );
        blocks(
          kids.filter((k) => k.type === 'detailsContent').flatMap((k) => k.content ?? []),
          node,
        );
        push(node);
      } else if (b.type === 'columnList' || b.type === 'column' || b.type === 'callout')
        blocks(kids, top());
      else if (texts && (b.type === 'paragraph' || b.type === 'blockquote'))
        push(make(b, plainText(b)));
    }
  };
  const readItem = (item: DocJson): MindNode => {
    const [first, ...rest] = item.content ?? [];
    const node = make(item, first ? plainText(first) : '');
    if (item.type === 'taskItem') node.done = !!item.attrs?.checked;
    blocks(rest, node);
    return node;
  };

  const root = make(null, title, { id: 'root' });
  blocks(doc.content ?? [], root);
  return !root.children.length && !texts ? toMindmap(doc, title, true) : root;
}

export interface Placed {
  node: MindNode;
  x: number;
  y: number;
  w: number;
  h: number;
  lines: string[];
  depth: number;
  /** Hauptast, für die Farbe; -1 in der Mitte */
  branch: number;
  side: -1 | 1;
  /** Mitte der Kante zum Elternknoten */
  from: { x: number; y: number } | null;
  folded: boolean;
}

export const FONT = [22, 16, 14] as const;
const fontOf = (depth: number) => FONT[Math.min(depth, 2)]!;
export const lineHeight = (depth: number) => Math.round(fontOf(depth) * 1.35);
const GAP_X = 56;
const GAP_Y = [0, 22, 10];

/** Umbrechen nach geschätzter Zeichenbreite; so bleibt das Anordnen ohne Browser rechenbar */
export function wrap(text: string, depth: number): { lines: string[]; width: number } {
  const char = fontOf(depth) * 0.56;
  const max = Math.floor((depth === 0 ? 300 : 240) / char);
  const lines: string[] = [];
  let line = '';
  for (const raw of text.split(' ')) {
    let word = raw;
    while (word.length > max) {
      if (line) lines.push(line);
      line = '';
      lines.push(word.slice(0, max));
      word = word.slice(max);
    }
    const next = line ? `${line} ${word}` : word;
    if (next.length > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line || !lines.length) lines.push(line);
  return { lines, width: Math.max(...lines.map((l) => l.length)) * char };
}

export interface MindLayout {
  nodes: Placed[];
  box: { x: number; y: number; w: number; h: number };
}

/** Mitte, davon Äste nach rechts und links, möglichst gleich hoch; Reihenfolge bleibt lesbar */
export function layoutMindmap(
  root: MindNode,
  folded: ReadonlySet<string>,
  /** Alle Äste nach rechts, für schmale Bildschirme */
  oneSided = false,
): MindLayout {
  const nodes: Placed[] = [];
  const size = (n: MindNode, depth: number) => {
    const { lines, width } = wrap(n.text || '…', depth);
    const pad = depth === 0 ? 28 : depth === 1 ? 16 : 6;
    return {
      lines,
      w: Math.round(width + pad * 2 + (n.done !== undefined ? 20 : 0)),
      h: lines.length * lineHeight(depth) + (depth === 0 ? 28 : depth === 1 ? 16 : 8),
    };
  };
  const kids = (n: MindNode) => (folded.has(n.id) ? [] : n.children);
  const heights = new Map<MindNode, number>();
  const measure = (n: MindNode, depth: number): number => {
    const list = kids(n).map((c) => measure(c, depth + 1));
    const gap = GAP_Y[Math.min(depth + 1, 2)]!;
    const total = Math.max(
      size(n, depth).h,
      list.reduce((a, b) => a + b, 0) + gap * Math.max(0, list.length - 1),
    );
    heights.set(n, total);
    return total;
  };
  measure(root, 0);

  const place = (
    n: MindNode,
    depth: number,
    side: -1 | 1,
    edge: number,
    top: number,
    branch: number,
    from: Placed['from'],
  ) => {
    const s = size(n, depth);
    const h = heights.get(n)!;
    const x = side === 1 ? edge : edge - s.w;
    const y = top + (h - s.h) / 2;
    nodes.push({ node: n, x, y, ...s, depth, branch, side, from, folded: folded.has(n.id) });
    const out = { x: side === 1 ? x + s.w : x, y: y + s.h / 2 };
    const gap = GAP_Y[Math.min(depth + 1, 2)]!;
    const list = kids(n);
    const all = list.reduce((a, c) => a + heights.get(c)!, 0) + gap * Math.max(0, list.length - 1);
    let at = top + (h - all) / 2;
    for (const c of list) {
      place(c, depth + 1, side, out.x + side * GAP_X, at, branch, out);
      at += heights.get(c)! + gap;
    }
  };

  const s = size(root, 0);
  nodes.push({
    node: root,
    x: -s.w / 2,
    y: -s.h / 2,
    ...s,
    depth: 0,
    branch: -1,
    side: 1,
    from: null,
    folded: folded.has(root.id),
  });
  const main = kids(root);
  const total = main.reduce((a, c) => a + heights.get(c)!, 0);
  // Die erste Hälfte nach Höhe steht rechts, der Rest links
  let sum = 0;
  let split = main.length;
  if (main.length > 2 && !oneSided)
    split =
      main.findIndex((c) => {
        sum += heights.get(c)!;
        return sum >= total / 2;
      }) + 1;
  for (const [side, from, to] of [
    [1, 0, split],
    [-1, split, main.length],
  ] as const) {
    const list = main.slice(from, to);
    const h =
      list.reduce((a, c) => a + heights.get(c)!, 0) + GAP_Y[1]! * Math.max(0, list.length - 1);
    let at = -h / 2;
    list.forEach((c, i) => {
      place(c, 1, side, side * (s.w / 2 + GAP_X * 1.4), at, from + i, {
        x: (side * s.w) / 2,
        y: 0,
      });
      at += heights.get(c)! + GAP_Y[1]!;
    });
  }
  const x = Math.min(...nodes.map((n) => n.x));
  const y = Math.min(...nodes.map((n) => n.y));
  return {
    nodes,
    box: {
      x,
      y,
      w: Math.max(...nodes.map((n) => n.x + n.w)) - x,
      h: Math.max(...nodes.map((n) => n.y + n.h)) - y,
    },
  };
}
