/** Teilt den Inhalt einer Seite in Folien für den Präsentationsmodus. */

export type DocJson = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: DocJson[];
};

export interface Slide {
  nodes: DocJson[];
  /** Sprechernotizen: Text aus Toggles mit der Überschrift "Notizen" */
  notes: string;
  /** Erste Überschrift oder Textzeile, für die Vorschau der nächsten Folie */
  title: string;
}

const NOTES = /^\s*(sprecher)?notiz(en)?\s*:?\s*$|^\s*(speaker )?notes?\s*:?\s*$/i;

/** Text eines Knotens, Blöcke durch Zeilenumbrüche getrennt */
export function plainText(node: DocJson): string {
  if (node.text !== undefined) return node.text;
  if (node.type === 'hardBreak') return '\n';
  const parts = (node.content ?? []).map(plainText);
  const inline = node.content?.some((c) => c.text !== undefined);
  return parts.filter(Boolean).join(inline ? '' : '\n');
}

const isBlank = (n: DocJson) => n.type === 'paragraph' && !n.content?.length;

function isNotes(n: DocJson): boolean {
  if (n.type !== 'details') return false;
  const summary = n.content?.find((c) => c.type === 'detailsSummary');
  return !!summary && NOTES.test(plainText(summary));
}

/**
 * Eine neue Folie beginnt bei jeder Trennlinie und bei jeder Überschrift der Ebenen 1 und 2.
 * Eine Überschrift direkt nach einer Trennlinie ergibt keine zusätzliche leere Folie.
 */
export function toSlides(doc: DocJson): Slide[] {
  const groups: DocJson[][] = [[]];
  for (const node of doc.content ?? []) {
    if (node.type === 'horizontalRule') {
      groups.push([]);
      continue;
    }
    const level = node.type === 'heading' ? Number(node.attrs?.level ?? 1) : 0;
    if (level === 1 || level === 2) groups.push([]);
    groups.at(-1)!.push(node);
  }
  return groups.flatMap((group) => {
    const notes = group
      .filter(isNotes)
      .map((n) => plainText({ content: n.content?.filter((c) => c.type !== 'detailsSummary') }))
      .join('\n');
    const nodes = group.filter((n) => !isNotes(n));
    while (nodes.length && isBlank(nodes[0]!)) nodes.shift();
    while (nodes.length && isBlank(nodes.at(-1)!)) nodes.pop();
    if (!nodes.length && !notes) return [];
    const title = nodes.map((n) => plainText(n).split('\n')[0]!.trim()).find(Boolean) ?? '';
    return [{ nodes, notes, title }];
  });
}
